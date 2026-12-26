"""Verify both release archives in a consumer with only the Vite+ peer."""

import hashlib
import json
import re
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

version = json.loads(Path("package.json").read_text())["version"]
tag = "v" + version
if len(sys.argv) > 1 and (
    sys.argv[1] != tag or not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+(?:-rc\.[1-9][0-9]*)?", tag)
):
    raise SystemExit(f"Expected tag {tag}")

for manifest in Path("packages").glob("*/package.json"):
    if json.loads(manifest.read_text())["version"] != version:
        raise SystemExit(f"Version mismatch in {manifest}")


def typed(*names):
    return {f"dist/{name}.{ext}" for name in names for ext in ("js", "d.ts")}


contents = {
    "vite-plugin-cinnamon": typed("index"),
    "vitest-cinnamon": {
        *typed("session", "config", "bridge", "compiler/index",
               "nested/host", "nested/options", "nested/install", "nested/protocol"),
        "dist/session.py",
        "dist/nested/agent.js",
        "dist/runner/platform.js",
        "dist/runner/runtime.js",
        "dist/runner/THIRD-PARTY.md",
    },
}


def unpack(name, modules):
    root = Path("packages") / name
    archive = Path("dist") / f"{name}-{version}.tgz"
    expected = contents[name] | {"package.json", "LICENSE", "README.md"}
    with tarfile.open(archive) as tar:
        if sorted(tar.getnames()) != sorted("package/" + file for file in expected):
            raise SystemExit(f"Unexpected package contents in {archive}")
        for file in expected:
            item = tar.getmember("package/" + file)
            if not item.isfile():
                raise SystemExit(f"Expected regular file {file}")
            data = tar.extractfile(item).read()
            if file == "package.json":
                manifest = json.loads(data)
                if manifest["name"] != name or manifest["version"] != version:
                    raise SystemExit(f"Incorrect identity in {archive}")
                if manifest.get("dependencies") or "workspace:" in data.decode():
                    raise SystemExit(f"Unresolved dependencies in {archive}")
            else:
                source = Path(file) if file == "LICENSE" else root / file
                if data != source.read_bytes():
                    raise SystemExit(f"Unexpected content in {file}")
            target = modules / name / file
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
    return f"{hashlib.sha256(archive.read_bytes()).hexdigest()}  {archive.name}\n"


with tempfile.TemporaryDirectory(prefix="cinnamon consumer ") as work:
    modules = Path(work) / "node_modules"
    checksums = "".join(unpack(name, modules) for name in contents)
    Path(work, "package.json").write_text('{"name":"consumer","private":true,"type":"module"}')
    Path(work, "probe.mjs").write_text("""
        import assert from "node:assert/strict"
        import {runCinnamon} from "vitest-cinnamon"
        import {nested} from "vitest-cinnamon/nested"
        assert.equal(typeof nested().session, "function")
        await assert.rejects(runCinnamon("missing.py", {monitors:[]}), /Expected one to four monitors/)
    """)
    subprocess.run(["node", "probe.mjs"], cwd=work, check=True)
    (modules / "vite-plus").symlink_to(Path("node_modules/vite-plus").resolve())
    Path(work, "extension.ts").write_text("export const answer = (): number => 42")
    Path(work, "build.mjs").write_text("""
        import assert from "node:assert/strict"
        import {bundle} from "vite-plugin-cinnamon"
        import {cinnamon} from "vitest-cinnamon/config"
        import {resolve} from "node:path"
        const output = await bundle({entry:resolve("extension.ts"), globalName:"Demo"})
        assert.ok(output.code.includes("Demo"))
        assert.equal(cinnamon().test.pool.name,"cinnamon")
    """)
    subprocess.run(["node", "build.mjs"], cwd=work, check=True)
Path("dist/SHA256SUMS").write_text(checksums)
print("Verified both archives, the legacy driver, provider, plugin and Vitest config")
