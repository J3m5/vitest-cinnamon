# vitest-cinnamon

Build Cinnamon extensions and run trusted integration tests inside a private
Cinnamon Wayland desktop. This [pnpm workspace](docs/workspace.md) produces
two archives. Version 0.3.0-rc.1 is a release candidate.

- [vite-plugin-cinnamon](packages/vite-plugin-cinnamon/README.md) builds
  JavaScript bundles for Cinnamon with Vite+.
- [vitest-cinnamon](packages/vitest-cinnamon/README.md) provides the
  [native Vitest pool](docs/native-vitest.md), nested session provider and
  the existing Python scenario API.

Each nested session uses Xvfb, a private D-Bus daemon and Bubblewrap. The
driver uses software rendering and checks the session before running code.

## Install

Download both archives and `SHA256SUMS` from the
[release candidate](https://github.com/J3m5/vitest-cinnamon/releases/tag/v0.3.0-rc.1)
or build them in `dist/` with `mise run install` and `mise run package`. Then
verify both archives and install the package you need. Use Vite+ 1.12.0 for
the native pool and compiler.

```sh
sha256sum --check SHA256SUMS
pnpm add -D ./vitest-cinnamon-0.3.0-rc.1.tgz vite-plus@1.12.0
pnpm add -D ./vite-plugin-cinnamon-0.3.0-rc.1.tgz
```

Keep the tarball in the consuming repository while using a file dependency.
Once a release is public, its direct GitHub Releases download URL also works
as a pnpm dependency. No npm registry publication is needed.

The test archive ships JavaScript, declarations and the Python driver.
The root export works without Vite+. Tested with Node 26 on
Linux Mint 27, Cinnamon 6.8 and Muffin 6.8. The host needs Xvfb, xauth, XWayland,
Bubblewrap with user namespaces, Mesa, dbus-run-session and system Python 3
with PyGObject. GTK clients also need GTK 3.

## Python scenario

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
`vX.Y.Z` tag on GitHub prepares a draft containing both verified archives and
SHA256SUMS. Check the draft before publishing. The manifest is private to
prevent accidental npm publication.

[GPL-3.0-or-later](LICENSE)
