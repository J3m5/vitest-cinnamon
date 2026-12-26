# vitest-cinnamon

Run a trusted Python scenario in a fresh Cinnamon Wayland session and check its
JSON result in Vitest. Each call starts Xvfb, a private D-Bus daemon and nested
Cinnamon under Bubblewrap. The driver uses software rendering and checks the
session, HOME and Wayland socket before running the scenario. It does not need
a running desktop. It is an ESM test helper, not a Vitest Browser provider.

## Install

Download the versioned tarball and SHA256SUMS from the same GitHub release.
For a local build, use the files in `dist/`. From the directory containing both
files, verify them before adding the tarball to your project.

```sh
sha256sum --check SHA256SUMS
pnpm add -D ./vitest-cinnamon-0.2.0.tgz
```

Keep the tarball in the consuming repository while using a file dependency.
Once a release is public, its direct GitHub Releases download URL also works
as a pnpm dependency. No npm registry publication is needed.

The package ships compiled JavaScript, declarations, the TypeScript source and
the Python driver. It has no runtime npm dependencies. Tested with Node 26 on
Linux Mint 27, Cinnamon 6.8 and Muffin 6.8. The host needs Xvfb, xauth, XWayland,
Bubblewrap with user namespaces, Mesa, dbus-run-session and system Python 3
with PyGObject. GTK clients also need GTK 3.

## Minimal scenario

```ts
import { expect, test } from "vitest"
import { runCinnamon } from "vitest-cinnamon"

test("Wayland", async () => {
  const result = await runCinnamon("tests/desktop.py")
  expect(result).toEqual({ wayland: true })
}, 65_000)
```

Save the following as `tests/desktop.py`. The two arguments give access to
Cinnamon Eval and the private session bus. Both D-Bus addresses point to that
bus. The scenario returns a JSON-serializable value.

```python
def run(query, bus):
    return {"wayland": query("imports.gi.Meta.is_wayland_compositor()")}
```

## Fixtures and virtual monitors

Paths resolve from the calling process's working directory. Only the scenario
and explicitly listed files are mounted from the project. Each fixture key
is a single filename in the private working directory. Use trusted files only.

```ts
await runCinnamon("tests/restore.py", {
  files: { "probe.py": "tests/helpers/probe.py" },
  archive: {
    path: "build/demo.zip",
    uuid: "demo@local",
    assets: ["settings-schema.json"],
  },
  monitors: [
    { width: 2560, height: 1600, scale: 1.25 },
    { width: 3840, height: 2160, scale: 1 },
  ],
})
```

An optional ZIP must contain a directory named after its UUID, with exactly
`metadata.json`, `extension.js` and the declared asset files. Use an empty
asset list for the minimal case. The driver checks the UUID and extracts the
files to `dist/<uuid>`. The scenario can read `CINNAMON_TEST_EXTENSION_DIR`
and controls installation, activation and cleanup in the disposable profile.

The optional layout arranges one to four outputs from left to right with the
first as primary. Muffin must support each mode and scale. The driver waits for
Cinnamon to reach RUNNING and checks the layout before starting the scenario.
The session timeout is 50 seconds. Use a longer timeout in the test runner.
Hardware acceleration, physical input and real power transitions are outside
the scope of these tests.

## Development

Review the configuration first. Use Git 2.54 or later for hk.

```sh
mise trust
mise install --locked
mise run install
mise run hooks:install
mise run quality:project
mise run test:nested
mise run ci:local
mise run release:prepare
```

The portable tests run without a desktop. The nested smoke test on Mint is
separate. Arbitre checks the workflow offline on the working tree or with
`mise run ci:local --ref HEAD` on a detached worktree. A matching stable
`vX.Y.Z` tag on GitHub prepares a draft containing the verified archive and
SHA256SUMS. Check the draft before publishing. The manifest is private to
prevent accidental npm publication.

[GPL-3.0-or-later](LICENSE)
