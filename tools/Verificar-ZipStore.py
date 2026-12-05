"""Validate a BMWLauncher ZIP against the exact Git commit. Run inside its checkout."""
import argparse
import hashlib
import json
import subprocess
import zipfile
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("zip", type=Path)
parser.add_argument("commit")
params = parser.parse_args()
git = lambda *args: subprocess.check_output(["git", *args])
commit = git("rev-parse", "--verify", params.commit + "^{commit}").decode().strip()
catalog = json.loads(git("show", commit + ":mgu-repo.json"))
components = [entry["path"] for entry in catalog["components"]]
prefix = "mgu-repo/BMWLauncher/"
expected = {}
for row in git("ls-tree", "-r", "-z", commit, "--", "mgu-repo.json", *components).split(b"\0"):
    if row:
        spec, name = row.split(b"\t", 1)
        mode, kind, oid = spec.decode("ascii").split()
        assert kind == "blob" and mode in {"100644", "100755"}
        expected[prefix + name.decode("utf8")] = oid

with zipfile.ZipFile(params.zip) as archive:
    assert archive.comment == commit.encode("ascii"), "Commit incorrecto"
    assert archive.testzip() is None, "CRC incorrecto"
    files = [item for item in archive.infolist() if not item.is_dir()]
    assert len(files) == len(expected), "Número de archivos incorrecto"
    for item in files:
        raw = archive.read(item)
        digest = hashlib.sha1(f"blob {len(raw)}\0".encode("ascii") + raw).hexdigest()
        assert expected.pop(item.filename) == digest, item.filename
    assert not expected
with params.zip.open("rb") as bundle:
    digest = hashlib.file_digest(bundle, "sha256").hexdigest()
print(f"{len(files)} archivos verificados en {commit}\n{digest}  {params.zip.name}")
