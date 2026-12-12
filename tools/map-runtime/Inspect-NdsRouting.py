#!/usr/bin/env python3
"""Inspect NDS level 13 routing topology and geometry without exporting coordinates."""

import argparse
import json
import sqlite3
from collections import Counter, defaultdict
from pathlib import Path

COORDINATE_SCALE = 180 / (1 << 31)
TILE_LEVEL = 13
LEVEL_BIT = 1 << (16 + TILE_LEVEL)
TILE_SPAN = 1 << (31 - TILE_LEVEL)
COORD_SHIFT = 6
PALETTE = 0x200
INTERSECTIONS = 0x100
BASE_LINKS = 0x080
LINK_ID_RANGES = 0x008
SIGNPOST_GROUPS = ((0x44, 0), (0x44, 0, 0x47), (0x44, 0, 0x48), (0x44, 0, 0x47, 0x48))


class Reader:
    def __init__(self, data):
        self.data = data
        self.position = 0

    def read(self, size):
        first = self.position // 8
        self.position += size
        last = (self.position + 7) // 8
        if last > len(self.data):
            raise ValueError("fin de grupo")
        return (int.from_bytes(self.data[first:last], 'big') >> ((-self.position) % 8)) & ((1 << size) - 1)

    def signed(self, size):
        value = self.read(size)
        return value - (1 << size) if value >= 1 << (size - 1) else value

    def skip(self, size):
        if self.position + size > len(self.data) * 8:
            raise ValueError("fin de grupo")
        self.position += size

    def var15(self):
        value = self.read(8)
        return value if value < 128 else ((value & 127) << 8) | self.read(8)

    def var29(self):
        length = 0
        for index in range(3):
            part = self.read(8)
            length = (length << 7) | (part & 127)
            if part < 128:
                return length
        return (length << 8) | self.read(8)

    def finish(self):
        remaining = len(self.data) * 8 - self.position
        if remaining > 7:
            raise ValueError(f"{remaining} bits sin leer")
        if remaining and self.read(remaining):
            raise ValueError("relleno inesperado al final del grupo")


def groups(blob):
    header = Reader(blob)
    flags = header.read(10)
    if header.read(6):
        raise ValueError("cabecera sin alinear")
    if flags == 0 and len(blob) == 2:
        return {}
    count = flags.bit_count()
    offsets = [header.read(32) for _ in range(count)]
    if (not offsets or offsets[0] != header.position // 8 or
            offsets != sorted(set(offsets)) or offsets[-1] >= len(blob)):
        raise ValueError("desplazamientos inválidos en la cabecera")
    return dict(zip((1 << bit for bit in reversed(range(10)) if flags & (1 << bit)),
                    (blob[start:end] for start, end in zip(offsets, offsets[1:] + [len(blob)]))))


def read_intersections(data, coordinate_bits, endpoints=None):
    reader = Reader(data)
    count = reader.read(16)
    nodes = []
    for index in range(count):
        east, north = reader.signed(coordinate_bits), reader.signed(coordinate_bits)
        degree = reader.read(8)
        if not 1 <= degree <= 16:
            raise ValueError(f'grado {degree} nudo {index}')
        for _ in range(degree):
            external = reader.read(1)
            if external:
                reader.var15()
            reference = reader.read(16)
            if endpoints is not None and not external:
                # The high bit marks the starting endpoint of the stored trace.
                ends = endpoints.setdefault(reference & 0x7fff, {})
                direction = reference >> 15
                if direction in ends:
                    raise ValueError("extremo de enlace repetido")
                ends[direction] = (east, north)
        nodes.append((east, north))
    reader.finish()
    return nodes


def read_attributes(data):
    reader = Reader(data)
    palette = [(reader.read(17), reader.read(7)) for _ in range(reader.var15())]
    reader.finish()
    return palette


def read_links(data, palette):
    reader = Reader(data)
    count = reader.read(16)
    for index in range(count):
        reader.var29()
        inline = reader.read(1)
        if inline:
            reader.read(24)
        else:
            if reader.var15() >= len(palette):
                raise ValueError(f"atributo fuera de la paleta en enlace {index}")
        if reader.read(8) == 0:
            raise ValueError(f'longitud 0 enlace {index}')
        reader.read(12)
    reader.finish()
    return count


def read_link_ids(data, link_count):
    if data is None:
        return range(link_count)
    reader = Reader(data)
    link_ids = []
    for _ in range(reader.read(16)):
        start, end = reader.read(16), reader.read(16)
        if (start > end or end >= 0x8000 or
                (link_ids and start <= link_ids[-1]) or len(link_ids) + end - start >= link_count):
            raise ValueError("rangos de identificadores de enlaces inválidos")
        link_ids.extend(range(start, end + 1))
    reader.finish()
    if len(link_ids) != link_count:
        raise ValueError("los rangos no abarcan todos los enlaces base")
    return link_ids


def read_shape_points(raw, link_count):
    header = Reader(raw)
    flags = header.read(2)
    if header.read(6):
        raise ValueError("cabecera geométrica sin alinear")
    offsets = [header.read(32) for _ in range(2 + flags.bit_count())]
    if header.read(16) != link_count:
        raise ValueError("las teselas de topología y geometría difieren en el número de enlaces")
    if (offsets[0] != header.position // 8 or offsets != sorted(set(offsets)) or
            offsets[-1] >= len(raw)):
        raise ValueError("desplazamientos inválidos de la geometría")
    if not flags & 1:
        return None

    reader = Reader(raw[offsets[1]:offsets[2]])
    records = []
    for _ in range(link_count):
        kind = reader.read(2)
        if kind == 3:
            raise ValueError("tipo de geometría reservado")
        points = [] if kind != 2 else None
        if kind == 1:
            size = reader.read(4)
            if not size:
                size = reader.read(8)
                if size == 255:
                    size = reader.read(16)
            if not size:
                raise ValueError("enlace con geometría sin puntos")
            width = reader.read(4) + 1
            x = y = 0
            for _ in range(size):
                x += reader.signed(width)
                y += reader.signed(width)
                if not (-32768 <= x <= 32767 and -32768 <= y <= 32767):
                    raise ValueError("punto de forma fuera de rango")
                points.append((x, y))
        if kind != 2 and reader.read(1):
            reader.read(8)
        records.append(points)
    reader.finish()
    return records


def guidance_blocks(blob):
    directory = Reader(blob)
    if directory.read(1):
        for _ in range(directory.var15()):
            directory.read(32)
    headers = []
    for _ in range(directory.var15()):
        types = tuple(directory.read(16) for _ in range(directory.read(8)))
        headers.append((types, directory.read(4), directory.read(32)))
    starts = [start for _, _, start in headers]
    if starts and (starts[0] != (directory.position + 7) // 8 or
                   starts != sorted(set(starts)) or starts[-1] >= len(blob)):
        raise ValueError("desplazamientos inválidos de la capa de guiado")
    for (types, target, start), end in zip(headers, starts[1:] + [len(blob)]):
        yield types, target, start, blob[start:end]


def skip_signpost_cell(reader):
    kind = reader.read(8)
    reader.skip(1)
    if kind not in (2, 3):
        return
    inline = reader.read(1)
    reference = reader.read(2)
    reader.skip(8 * reader.var15() if inline else 32)
    if reference:
        reader.skip(16)
    if reader.read(1):
        reader.var29()
        reader.var29()


def read_signpost_link(reader):
    # libnav_ndslib.so: eSIGNPOST dispatch at 0x25a683, value reader at 0x25808c.
    tile_index = reader.var15() if reader.read(1) else None
    link = reader.read(16)
    if reader.read(1):
        reader.skip(16)
    reader.var29()
    reader.var29()
    rows = reader.read(8)
    columns = reader.read(8)
    extra_a = reader.read(1)
    extra_b = reader.read(1)
    reader.skip(2 + 32 * (extra_a + extra_b))
    for _ in range(rows * columns):
        skip_signpost_cell(reader)
    return tile_index, link & 0x7fff, link >> 15


def read_signpost_references(reader, slots, types):
    # A nonzero slot starts with 10 for one value or 11 plus an 8-bit count.
    for slot in range(slots):
        if not reader.read(1):
            continue
        value_bit_offset = reader.position
        count = reader.read(8) if reader.read(1) else 1
        if count == 0:
            raise ValueError("lista de señales vacía")
        reader.skip(-reader.position % 8)
        for _ in range(count):
            source_end = 1 - reader.read(1)
            tile_index, target_link, target_end = read_signpost_link(reader)
            read_compact_position(reader)
            read_compact_position(reader)
            if 0x47 in types:
                reader.skip(16)
            if 0x48 in types:
                reader.skip(14)
            yield slot, value_bit_offset, source_end, tile_index, target_link, target_end
    reader.finish()


def summarize_signpost_blocks(blob, link_ids, endpoints):
    blocks = []
    if not blob:
        return blocks
    local_ids = set(link_ids)
    local_span = link_ids[-1] + 1 if link_ids else 0
    # CStandardAttributeValue::getSignpost checks eSIGNPOST (0x44).
    for types, target, offset, block in guidance_blocks(blob):
        if not types or types[0] != 0x44:
            continue
        reader = Reader(block)
        mode = reader.read(2)
        slots = reader.var15() if mode == 2 else None
        summary = {"types": [hex(value) for value in types], "target": target,
                   "offset": offset, "bytes": len(block), "mode": mode, "sparse_slots": slots}
        local_source = target == 1 and slots == local_span
        if slots is not None and types in SIGNPOST_GROUPS and (local_source or target == 3):
            relationships = Counter()
            references = read_signpost_references(reader, slots, types)
            for slot, value_offset, source_end, tile_index, target_link, target_end in references:
                if local_source and "first_entry" not in summary:
                    summary["first_entry"] = {"slot": slot, "value_bit_offset": 8 * offset + value_offset,
                                              "matches_local_id": slot in local_ids}
                if target == 3:
                    relationships["other_source_namespace"] += 1
                elif tile_index is not None:
                    relationships["other_target_tile"] += 1
                else:
                    a = endpoints.get(slot, {}).get(source_end)
                    b = endpoints.get(target_link, {}).get(target_end)
                    if a is None or b is None:
                        relationships["missing_local_ends"] += 1
                    elif a == b:
                        relationships["shared_local_end"] += 1
                        summary.setdefault("first_shared_local_end", {
                            "source_link": slot, "source_end": source_end,
                            "target_link": target_link, "target_end": target_end,
                        })
                    else:
                        relationships["different_local_ends"] += 1
            summary["decoded_values"] = sum(relationships.values())
            summary["relationships"] = dict(relationships)
        blocks.append(summary)
    return blocks


def read_compact_position(reader):
    position = reader.read(4)
    if position == 15:
        position = reader.read(8)
        if position == 255:
            position = reader.read(16)
    return position


def road_level_records(blob, link_ids):
    records = defaultdict(list)
    if not blob:
        return records
    valid_ids = set(link_ids)
    sparse_size = link_ids[-1] + 1 if link_ids else 0
    for types, target, _, block in guidance_blocks(blob):
        if types != (0x85, 0) or target != 2:
            continue
        reader = Reader(block)
        if reader.read(2) != 2 or reader.var15() != sparse_size:
            raise ValueError("formato Z de enlace distinto del cotejado")
        # A nonzero slot starts with 10 for one value or 11 for a list.
        # Values follow that slot immediately, before the next presence bit.
        for link_id in range(sparse_size):
            if not reader.read(1):
                continue
            if link_id not in valid_ids:
                raise ValueError("referencia Z a un enlace inexistente")
            count = reader.read(8) if reader.read(1) else 1
            reader.read(-reader.position % 8)
            for _ in range(count):
                level = reader.signed(8)
                start = read_compact_position(reader)
                end = read_compact_position(reader)
                records[link_id].append((level, start, end))
        reader.finish()
    return records


def summarize_road_levels(blob, link_ids, shapes, endpoints):
    records = road_level_records(blob, link_ids)
    values = Counter()
    missing_geometry = ranges = external_positions = 0
    shared = defaultdict(dict)
    if shapes is None:
        shapes = [None] * len(link_ids)
    for link_id, shape in zip(link_ids, shapes):
        start_end = endpoints.get(link_id, {})
        for level, start, end in records.get(link_id, ()):
            values[level] += 1
            ranges += start != end
            if shape is None or len(start_end) != 2:
                missing_geometry += 1
                continue
            if not 0 <= start <= end <= len(shape) + 1:
                external_positions += 1
                continue
            if start == end and 0 < start <= len(shape):
                x, y = start_end[1]
                dx, dy = shape[start - 1]
                shared[x + dx, y + dy].setdefault(link_id, set()).add(level)
    shared_disagreements = sum(
        len({next(iter(levels)) for levels in links.values() if len(levels) == 1}) >= 2
        for links in shared.values()
    )
    return {
        "links_with_levels": len(records),
        "encoded_levels": dict(sorted(values.items())),
        "positions_without_local_geometry": missing_geometry,
        "ranges": ranges,
        "positions_outside_shape_indices": external_positions,
        "shared_interior_vertices_with_distinct_levels": shared_disagreements,
    }


def read_vehicle_conditions(block, target):
    reader = Reader(block)
    if target not in (1, 2, 3, 4) or reader.read(2) != 2:
        raise ValueError("formato de condición de vehículo distinto del cotejado")
    size = reader.var15()
    rows = []
    for index in range(size):
        if not reader.read(1):
            continue
        count = reader.read(8) if reader.read(1) else 1
        if not count or reader.read(-reader.position % 8):
            raise ValueError("lista de condiciones de vehículo inválida")
        for _ in range(count):
            flag = reader.read(1) if target in (1, 3) else None
            rows.append((index, flag, reader.read(8)))
    reader.finish()
    return size, rows


def summarize_vehicle_conditions(blob, link_ids):
    scopes = Counter()
    decoded = defaultdict(Counter)
    flags = defaultdict(Counter)
    associated = Counter()
    unread = unlinked = 0
    links = set()
    valid = set(link_ids)
    size = link_ids[-1] + 1 if link_ids else 0
    for types, target, _, block in guidance_blocks(blob) if blob else ():
        if types != (0x21, 0x38):
            continue
        scopes[target] += 1
        try:
            slots, rows = read_vehicle_conditions(block, target)
        except ValueError:
            unread += 1
            continue
        decoded[target].update(f"{value:#04x}" for _, _, value in rows)
        if target in (1, 3):
            flags[target].update(flag for _, flag, _ in rows)
        # Scopes 3 and 4 need their own index. An overlapping value in the
        # base link ID space does not establish a relationship.
        if target not in (1, 2) or slots != size or any(index not in valid for index, _, _ in rows):
            unlinked += len(rows)
            continue
        links.update(index for index, _, _ in rows)
        associated.update(f"{value:#04x}" for _, _, value in rows)
    return {
        "blocks_by_scope": dict(scopes),
        "raw_values_by_scope": {scope: dict(values) for scope, values in decoded.items()},
        "raw_flags_by_scope": {scope: dict(values) for scope, values in flags.items()},
        "linked_vehicle_values": dict(associated),
        "links_with_vehicle_values": len(links),
        "records_without_verified_link": unlinked,
        "unread_blocks": unread,
    }


def summarize_geometry(link_ids, records, endpoints):
    summary = {"complete_straight_links": 0, "complete_shaped_links": 0,
               "unresolved_links": 0, "shape_points": 0}
    for link_id, points in zip(link_ids, records):
        if points is None or len(endpoints.get(link_id, {})) != 2:
            summary["unresolved_links"] += 1
        elif points:
            summary["complete_shaped_links"] += 1
            summary["shape_points"] += len(points)
        else:
            summary["complete_straight_links"] += 1
    return summary


def morton_axis(value):
    value &= 0x5555555555555555
    value = (value | value >> 1) & 0x3333333333333333
    value = (value | value >> 2) & 0x0f0f0f0f0f0f0f0f
    value = (value | value >> 4) & 0x00ff00ff00ff00ff
    value = (value | value >> 8) & 0x0000ffff0000ffff
    return (value | value >> 16) & 0xffffffff


def signed32(value):
    value &= 0xffffffff
    return value - (1 << 32) if value >= 1 << 31 else value


def tile_nodes(tile, nodes):
    # The leading level bit sits above the coordinate bits. See 0x273cd9.
    key = tile ^ LEVEL_BIT
    east = signed32(morton_axis(key) * TILE_SPAN + TILE_SPAN // 2)
    north = signed32(morton_axis(key >> 1) * TILE_SPAN + TILE_SPAN // 2)
    return {(east + (dx << COORD_SHIFT), north + (dy << COORD_SHIFT)) for dx, dy in nodes}


def inside(point, bounds):
    east, north = point
    west, south, east_limit, north_limit = bounds
    return west <= east * COORDINATE_SCALE <= east_limit and south <= north * COORDINATE_SCALE <= north_limit


def inspect_tile(db, tile, geometry=False, road_levels=False, signposts=False, vehicle_conditions=False):
    if not LEVEL_BIT <= tile < LEVEL_BIT * 2:
        raise ValueError(f"{tile}: solo nivel 13")
    row = db.execute("SELECT versionId, ndsData FROM routingTileTable WHERE id = ?", (tile,)).fetchone()
    if row is None:
        raise ValueError(f"{tile}: tesela ausente")
    revision, raw = row
    if len(raw) > 2_000_000:
        raise ValueError(f"{tile}: supera el límite de la sonda")
    sections = groups(raw)
    empty_count = b"\x00\x00"
    palette = read_attributes(sections.get(PALETTE, b"\x00"))
    links = read_links(sections.get(BASE_LINKS, empty_count), palette)
    coord_bits = 32 - TILE_LEVEL - COORD_SHIFT
    endpoints = {} if geometry or road_levels or signposts else None
    nodes = read_intersections(sections.get(INTERSECTIONS, empty_count), coord_bits, endpoints)
    counts = {
        "tile": tile,
        "revision": revision,
        "group_sizes": {f"{flag:#05x}": len(data) for flag, data in sections.items()},
        "attribute_palette": len(palette),
        "intersections": len(nodes),
        "base_links": links,
    }
    if geometry or road_levels or signposts or vehicle_conditions:
        needs_guidance = road_levels or signposts or vehicle_conditions
        columns = "versionId, ndsData, guidanceAttributeLayer" if needs_guidance else "versionId, ndsData"
        row = db.execute(f"SELECT {columns} FROM routingAuxTileTable WHERE id = ?", (tile,)).fetchone()
        if row is not None and row[0] != revision:
            raise ValueError(f"{tile}: revisiones de topología y geometría diferentes")
        link_ids = read_link_ids(sections.get(LINK_ID_RANGES), links)
        if geometry or road_levels:
            shapes = read_shape_points(row[1], links) if row is not None else None
            if geometry:
                counts["geometry"] = summarize_geometry(link_ids, shapes, endpoints) if shapes is not None else None
            if road_levels:
                counts["road_levels"] = summarize_road_levels(row[2] if row else None, link_ids, shapes, endpoints)
        if signposts:
            counts["local_link_id_span"] = link_ids[-1] + 1 if link_ids else 0
            counts["signpost_blocks"] = summarize_signpost_blocks(row[2] if row else None, link_ids, endpoints)
        if vehicle_conditions:
            counts["vehicle_conditions"] = summarize_vehicle_conditions(row[2] if row else None, link_ids)
    return counts, tile_nodes(tile, nodes)


def compare_index(db, nodes, bounds):
    selected = {point for point in nodes if inside(point, bounds)}
    indexed = set()
    for (code,) in db.execute("SELECT DISTINCT mortonCode FROM crossroadFtsTable"):
        point = signed32(morton_axis(code)), signed32(morton_axis(code >> 1))
        if inside(point, bounds):
            indexed.add(point)
    return {
        "routing_intersections": len(selected),
        "indexed_intersections": len(indexed),
        "exact_matches": len(selected.intersection(indexed)),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("tiles", nargs="+", type=int)
    parser.add_argument("--bounds", nargs=4, type=float, metavar=("WEST", "SOUTH", "EAST", "NORTH"))
    parser.add_argument("--geometry", action="store_true", help="Coteja los puntos de forma y sus extremos locales")
    parser.add_argument("--road-levels", action="store_true", help="Coteja niveles Z BMW con los enlaces y sus posiciones de forma")
    parser.add_argument("--signposts", action="store_true", help="Identifica los bloques BMW de señalización en la capa de guiado")
    parser.add_argument("--vehicle-conditions", action="store_true",
                        help="Coteja los valores de vehículo de BMW con los identificadores locales de enlace")
    args = parser.parse_args()
    if args.bounds and not (-180 <= args.bounds[0] < args.bounds[2] <= 180 and
                            -90 <= args.bounds[1] < args.bounds[3] <= 90):
        parser.error("--bounds requiere oeste sur este norte en orden creciente")

    tiles = []
    nodes = set()
    with sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True) as db:
        try:
            for tile in args.tiles:
                counts, coordinates = inspect_tile(db, tile, args.geometry, args.road_levels,
                                                   args.signposts, args.vehicle_conditions)
                tiles.append(counts)
                if args.bounds:
                    nodes.update(coordinates)
            result = {"tiles": tiles}
            if args.bounds:
                result["crossroad_index"] = compare_index(db, nodes, args.bounds)
        except (ValueError, sqlite3.Error) as error:
            parser.exit(1, f"{error}\n")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
