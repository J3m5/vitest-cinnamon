"""Check the packed files and resolve the public export in a clean consumer."""

import hashlib
import json
import re
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

project = json.loads(Path("package.json").read_text())
archive = Path("dist") / f"vitest-cinnamon-{project['version']}.tgz"
expected = {*project["files"], "README.md", "LICENSE", "package.json"}
with tempfile.TemporaryDirectory() as work, tarfile.open(archive) as tar:
    target = Path(work) / "node_modules/vitest-cinnamon"
    names = [entry.name for entry in tar]
    if sorted(names) != sorted("package/" + name for name in expected):
        raise SystemExit(f"Unexpected package contents: {names}")
    for name in expected:
        data = tar.extractfile("package/" + name).read()
        if name != "package.json" and data != Path(name).read_bytes():
            raise SystemExit(f"Unexpected package content: {name}")
        file = target / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(data)
    (Path(work) / "package.json").write_text('{"name":"consumer","private":true}')
    (Path(work) / "probe.mjs").write_text("""
        import assert from "node:assert/strict";
        import {runCinnamon} from "vitest-cinnamon";
        assert.equal(import.meta.resolve("vitest-cinnamon"),
            new URL("./node_modules/vitest-cinnamon/dist/session.js",import.meta.url).href);
        await assert.rejects(runCinnamon("missing.py", {monitors:[]}), /Expected one to four monitors/);
    """)
    subprocess.run(["node", "probe.mjs"], cwd=work, check=True)
print("Packed ESM export and Python driver verified")


tag = "v" + project["version"]
if len(sys.argv) > 1 and (
    sys.argv[1] != tag or not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", tag)
):
    raise SystemExit(f"Expected tag {tag}")
digest = hashlib.sha256(archive.read_bytes()).hexdigest()
Path("dist/SHA256SUMS").write_text(f"{digest}  {archive.name}\n")
