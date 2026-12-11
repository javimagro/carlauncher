"""Export the DriveHub IP catalog and its logos for BMWLauncher."""
import gzip
import io
import json
import re
import sys
import unicodedata
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image

GROUPS = {"populares": "popular", "musicales": "music", "deportivas": "sports"}
CHAINS = (
    "cope", "ser", "cadena ser", "onda cero", "radio nacional", "radio 5",
    "radio marca", "esradio", "cadena 100", "cadena dial", "europa fm",
    "canal sur radio", "rock fm", "kiss fm", "melodia fm",
)


def normalize(value):
    return " ".join("".join(
        char for char in unicodedata.normalize("NFD", value.lower())
        if not unicodedata.combining(char)
    ).split())


def canonical(name):
    if name.startswith("los 40"):
        name = "los40" + name[6:]
    for family in ("los40 classic", "los40 urban", "los40 dance", "los40", *CHAINS):
        if name == family or name.startswith(family + " "):
            return {"ser": "cadena ser", "radio 5": "radio 5 rne"}.get(family, family)
    return name


def public_stream(stream):
    url = urlsplit(stream["url"])
    return (url.scheme in ("http", "https") and not url.username and not url.password
            and re.fullmatch(r"[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}", url.hostname or ""))


def main(source):
    assets = source / "app/src/main/assets"
    output = Path(__file__).resolve().parents[1] / "native/javi-carlab"
    stations = json.loads((assets / "radio_stations.json").read_bytes())
    unique = {}
    for station in stations:
        if station["enabled"]:
            unique.setdefault(canonical(normalize(station["name"])), station)

    logos = {}
    catalog = []
    with (output / "radio-logos.bin").open("wb") as bundle:
        for station in sorted(unique.values(), key=lambda row: normalize(row["name"])):
            streams = sorted(filter(public_stream, station["streams"]), key=lambda stream: not stream["primary"])
            if not streams:
                continue
            row = {
                "id": station["id"], "name": station["name"], "shortName": station["shortName"],
                "groups": [GROUPS[c] for c in map(normalize, station["categories"]) if c in GROUPS],
                "streams": list(dict.fromkeys(stream["url"] for stream in streams)),
                "description": station["city"] or station["region"] or station["description"],
                "epg": station["epgId"] or station["id"], "favorite": station["favorite"],
            }
            logo = station["logoUrl"] or ""
            if logo.startswith("file:///android_asset/logos/"):
                filename = Path(logo).name
                if filename not in logos:
                    with Image.open(assets / "logos" / filename) as image:
                        image = image.convert("RGBA")
                        image.thumbnail((144, 144), Image.Resampling.LANCZOS)
                        buffer = io.BytesIO()
                        image.quantize(colors=192).save(buffer, "PNG", optimize=True)
                    data = buffer.getvalue()
                    logos[filename] = [bundle.tell(), len(data)]
                    bundle.write(data)
                row["logo"] = logos[filename]
            elif logo.startswith("https://"):
                row["logoUrl"] = logo
            catalog.append(row)
    data = json.dumps(catalog, ensure_ascii=False, separators=(",", ":")).encode()
    (output / "radio-catalog.json.gz").write_bytes(gzip.compress(data, mtime=0))
    print(f"{len(catalog)} emisoras, {len(logos)} logos locales")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
