#!/usr/bin/env python3
"""Inspect a small local BMW ZV-zstd NDS copy with Python 3.14 or newer."""

import argparse
from contextlib import closing
import hashlib
import json
from pathlib import Path
import sqlite3

from compression import zstd


SIGNATURE = b"ZV-zstd\0"
SQLITE_SIGNATURE = b"SQLite format 3\0"
PAGE_BYTES = 65536
MAX_PAGES = 512
INDEX_START = 200
INDEX_ENTRY_BYTES = 8
FRAME_HEADER_BYTES = 6


def read_exact(source, offset, length, file_size):
    if offset < 0 or offset + length > file_size:
        raise ValueError(f"Lectura fuera del fichero en {offset:#x}")
    source.seek(offset)
    data = source.read(length)
    if len(data) != length:
        raise ValueError(f"Lectura incompleta en {offset:#x}")
    return data


def decode_pages(source, file_size):
    header = read_exact(source, 0, INDEX_START, file_size)
    if not header.startswith(SIGNATURE) or header[16:18] != b"\x00\x01":
        raise ValueError("Cabecera ZV-zstd o tamaño de página desconocidos")
    page_count = int.from_bytes(header[28:32], "big")
    if not 0 < page_count <= MAX_PAGES:
        raise ValueError(f"El ensayo admite entre 1 y {MAX_PAGES} páginas, el fichero declara {page_count}")

    index_size = page_count * INDEX_ENTRY_BYTES
    packed_index = read_exact(source, INDEX_START, index_size, file_size)
    for page in range(page_count):
        start = page * INDEX_ENTRY_BYTES
        entry = packed_index[start:start + INDEX_ENTRY_BYTES]
        offset = int.from_bytes(entry[:5], "big")
        frame_size = int.from_bytes(entry[5:], "big") >> 7
        if entry == b"\0" * INDEX_ENTRY_BYTES and page:
            yield bytes(PAGE_BYTES)
            continue
        if offset < INDEX_START + index_size or not frame_size:
            raise ValueError(f"Índice inválido de la página {page + 1}")
        block = read_exact(source, offset, FRAME_HEADER_BYTES + frame_size, file_size)
        if int.from_bytes(block[:4], "big") >> 1 != page + 1:
            raise ValueError(f"Bloque de la página {page + 1} con identificador distinto")
        decoder = zstd.ZstdDecompressor()
        data = decoder.decompress(block[FRAME_HEADER_BYTES:], max_length=PAGE_BYTES + 1)
        if len(data) != PAGE_BYTES or not decoder.eof or decoder.unused_data:
            raise ValueError(f"Página {page + 1} con un marco zstd inválido")
        if not page and not data.startswith(SQLITE_SIGNATURE):
            raise ValueError("La primera página no contiene una cabecera SQLite")
        yield data


def inspect(path):
    with path.open("rb") as source:
        size = source.seek(0, 2)
        database = b"".join(decode_pages(source, size))

    with closing(sqlite3.connect(":memory:")) as connection:
        connection.deserialize(database)
        connection.execute("PRAGMA query_only=ON")
        connection.execute("PRAGMA trusted_schema=OFF")
        check = connection.execute("PRAGMA quick_check").fetchall()
        if check != [("ok",)]:
            raise ValueError("SQLite no valida la base reconstruida")
        tables = [name for (name,) in connection.execute(
            "SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name"
        )]
        # Inspects only structure and counts. Route coordinates and tile bodies stay local.
        counts = {}
        for table in ("productDbTable", "bmdTileTable", "bmdTilePatternTable", "routingTileTable",
                      "bodyGeometryBlobTable", "jvPath3DTileTable"):
            if table in tables:
                counts[table] = connection.execute(f'SELECT count(*) FROM "{table}"').fetchone()[0]
    return {"bytes_nds": size, "pages": len(database) // PAGE_BYTES, "quick_check": "ok",
            "sqlite_sha256": hashlib.sha256(database).hexdigest(), "tables": tables, "counts": counts}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("nds", type=Path, help="Fichero NDS local extraído previamente")
    args = parser.parse_args()
    try:
        result = inspect(args.nds)
    except (OSError, ValueError, sqlite3.Error, zstd.ZstdError) as error:
        parser.exit(1, f"No se pudo validar la copia NDS: {error}\n")
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
