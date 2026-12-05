"""Prepare the CarLauncher ODbL road-alert snapshot for paged reads by Node 8."""
import argparse
import collections
import gzip
import json
import math
import sqlite3
import struct
from pathlib import Path


def encode(value):
    return json.dumps(value, separators=(",", ":"), ensure_ascii=True, allow_nan=False).encode("ascii")


def build(source, destination):
    db = sqlite3.connect(":memory:")
    with gzip.open(source) as stream:
        db.deserialize(stream.read())
    metadata = dict(db.execute("select key,value from metadata"))
    if metadata.get("catalog_version") != "4" or metadata.get("license") != "ODbL-1.0":
        raise ValueError("Se esperaba el catálogo ODbL v4 de CarLauncher")
    cells = collections.defaultdict(lambda: {"roads": [], "cameras": []})
    approaches = collections.defaultdict(list)
    for key, way, origin, heading in db.execute("select source_id,way_id,provenance,direction_degrees from alert_approaches order by source_id,way_id"):
        approaches[key].append([way, origin, heading])
    for key, kind, lat, lon, limit in db.execute("select source_id,category,latitude,longitude,speed_limit_kph from road_alerts order by source_id"):
        cells[math.floor(lat * 25), math.floor(lon * 25)]["cameras"].append([key, kind, lat, lon, limit, approaches[key]])
    query = "select section_id,way_id,start_node,end_node,start_lat,start_lon,end_lat,end_lon,one_way from road_sections order by section_id"
    for road in db.execute(query):
        a, b, c, d = road[4:8]
        for y in range(math.floor(min(a, c) * 25), math.floor(max(a, c) * 25) + 1):
            for x in range(math.floor(min(b, d) * 25), math.floor(max(b, d) * 25) + 1):
                cells[y, x]["roads"].append(road)
    db.close()
    directory, parts, offset = {}, [], 0
    for (y, x), cell in sorted(cells.items()):
        block = encode(cell)
        if len(block) > 1024 * 1024:
            raise ValueError("Región demasiado grande")
        directory[f"{y},{x}"] = [offset, len(block)]
        parts.append(block)
        offset += len(block)
    header = encode(directory)
    with destination.open("wb") as stream:
        stream.write(b"RAD1" + struct.pack("<I", len(header)) + header)
        stream.writelines(parts)
    print(f"{len(cells)} regiones, {destination.stat().st_size} bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("catalog", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    build(args.catalog, args.output)
