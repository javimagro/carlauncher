#!/usr/bin/env python3
"""Inspect the NDS level 13 routing topology without exporting coordinates."""

import argparse
import json
import sqlite3
from pathlib import Path

COORDINATE_SCALE = 180 / (1 << 31)
TILE_LEVEL = 13
LEVEL_BIT = 1 << (16 + TILE_LEVEL)
TILE_SPAN = 1 << (31 - TILE_LEVEL)
COORD_SHIFT = 6
PALETTE = 0x200
INTERSECTIONS = 0x100
BASE_LINKS = 0x080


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


def read_intersections(data, coordinate_bits):
    reader = Reader(data)
    count = reader.read(16)
    nodes = []
    for index in range(count):
        east, north = reader.signed(coordinate_bits), reader.signed(coordinate_bits)
        degree = reader.read(8)
        if not 1 <= degree <= 16:
            raise ValueError(f'grado {degree} nudo {index}')
        for _ in range(degree):
            if reader.read(1):
                reader.var15()
            reader.read(16)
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


def inspect_tile(db, tile):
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
    nodes = read_intersections(sections.get(INTERSECTIONS, empty_count), coord_bits)
    return {
        "tile": tile,
        "revision": revision,
        "group_sizes": {f"{flag:#05x}": len(data) for flag, data in sections.items()},
        "attribute_palette": len(palette),
        "intersections": len(nodes),
        "base_links": links,
    }, tile_nodes(tile, nodes)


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
    args = parser.parse_args()
    if args.bounds and not (-180 <= args.bounds[0] < args.bounds[2] <= 180 and
                            -90 <= args.bounds[1] < args.bounds[3] <= 90):
        parser.error("--bounds requiere oeste sur este norte en orden creciente")

    tiles = []
    nodes = set()
    with sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True) as db:
        try:
            for tile in args.tiles:
                counts, coordinates = inspect_tile(db, tile)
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
