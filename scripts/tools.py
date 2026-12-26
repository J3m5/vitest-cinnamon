"""Limit mise maintenance to this project and keep the two runtime pins aligned."""

import json
import subprocess as sp
import sys
import tomllib
from pathlib import Path


def versions():
    return tomllib.loads(Path("mise.toml").read_text())["tools"]


def sync(path, expected, replacement):
    text = path.read_text()
    if text.count(expected) != 1:
        raise SystemExit(f"Expected {expected} in {path}. Check runtime pins.")
    if replacement != expected:
        path.write_text(text.replace(expected, replacement))


def runtime_pins(old, new):
    sync(
        Path("package.json"),
        f'"packageManager": "pnpm@{old["pnpm"]}"',
        f'"packageManager": "pnpm@{new["pnpm"]}"',
    )
    sync(
        Path(".github/workflows/ci.yml"),
        f'node-version: "{old["node"]}"',
        f'node-version: "{new["node"]}"',
    )


if __name__ == "__main__":
    tools = versions()
    runtime_pins(tools, tools)
    if sys.argv[1] == "update":
        sp.run(["mise", "upgrade", "--bump", "--no-prune", *tools], check=True)
        runtime_pins(tools, versions())
        sp.run(["mise", "lock"], check=True)
    else:
        changes = json.loads(sp.check_output(
            ["mise", "outdated", "--no-global", "--bump", "--json", *tools]
        ))
        for name, info in changes.items():
            print(f"{name} {info['current']} -> {info['latest']}")
        if changes:
            raise SystemExit(1)
        print(f"{len(tools)} mise tools up to date")
