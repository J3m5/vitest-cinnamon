# Cinnamon workspace

The four packages share a pnpm lockfile, a version and a CI workflow. Use
`mise run install` and `mise run build` at the root. pnpm builds dependencies
before their dependants. The public integration consumes the compiled outputs
of the other three packages.

| Package | Responsibility | Distribution |
| --- | --- | --- |
| [vite-plugin-cinnamon](../packages/vite-plugin-cinnamon/README.md) | IIFE compilation, maps, watched modules and Node import checks | Own archive and embedded compiler |
| cinnamon-nested | Bubblewrap, private D-Bus, virtual displays, archive checks and the CJS agent | Embedded in the test archive |
| vitest-cinnamon-runner | CJS platform shims, guest worker state, test selection and execution | Embedded in the test archive |
| [vitest-cinnamon](../packages/vitest-cinnamon/README.md) | Vitest pool, host bridge, suite transform and Python compatibility | Own archive |

## Build boundaries

- The compiler uses Vite+ without importing the Vitest runner or the provider.
  It accepts TypeScript and leaves Cinnamon globals to the shell.
- The provider exposes a Node API. Compile its agent separately with no Node
  types. Resolve the agent relative to its installed module.
- The runner bundles the platform shims with their licenses. The runner and
  each suite resolve Vitest through the same Vite+ installation at build time.
- The public integration stages compiled files using workspace package
  resolution. Its package imports map `#compiler` and `#nested` to those files.
  Only the config export needs Vite+. The Python driver remains at the root
  export. Desktop configuration for the two extensions lives in
  `tests/acceptance/config.ts`, outside the published code.

## Distribution checks

`mise run package` writes two archives and a shared checksum file into
`dist/`. The checker verifies the exact member lists and compiled contents,
loads both runtime exports without Vite+, then supplies the peer to test the
compiler and pool configuration. The pnpm workspace dependencies are build
inputs. Consumers install no private registry dependencies.

`mise run ci:local --ref HEAD` compares the workspace manifests and lockfiles,
then replays the verification job on the committed tree. For a release, update
the version in the root and all four manifests together. A matching tag prepares
both archives in one GitHub draft. Tags ending in `-rc.N` (N starts at 1)
produce prereleases and leave the latest stable release unchanged.

## Mint acceptance procedure

Use a fresh consumer with Node 26, Vite+ 1.12.0 and both local tarballs.
Include a space in its path to exercise module-relative assets.

1. Copy the two extensions and their shared tooling into the consumer.
   Replace their build config with the plugin example. Set the global name
   to `WindowMemory` or `LockedPower`. Run `vp build` in each extension.
2. Run `extension.py assemble` and `extension.py package` from the existing
   extension tooling. Run the CJS smoke and integration scripts, including
   the placement script for Window Memory.
3. Copy `tests/pool.config.ts`, `tests/pool` and `tests/acceptance`. Point
   `WINDOW_MEMORY_ZIP` and `LOCKED_POWER_ZIP` to the freshly assembled ZIPs.
   Run the [native checks](native-vitest.md) using the installed config export.
4. Run both extensions' existing Python-backed nested suites from their
   directories. Keep the two original projects on their published dependency
   until the verified release assets are available.

No desktop installation is required. Only test trusted code and ZIPs.
