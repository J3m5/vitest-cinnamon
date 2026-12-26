# Vitest Cinnamon workspace proposal

Evaluated on 2026-12-26. The repository still builds version 0.2.0 from the
root. This proposal covers the [native prototype](native-vitest.md).

## Recommendation

Use a pnpm workspace with three source packages and one release archive.
Keep one version, one lockfile and one CI workflow. Split the sources before
exposing a stable native API. Keep the current release available while the
new archive is qualified.

| Proposed path | Responsibility | Dependencies |
| --- | --- | --- |
| `packages/nested` | Node session provider, ZIP checks, protocol and CJS agent | Node built-ins and system tools |
| `packages/runner` | In-shell Vitest runner, platform shims and result types | Pinned Vitest adapter and shims |
| `packages/vitest-cinnamon` | Public entry points, pool, Vite transform, bridge and legacy driver | Both private packages at build time |
| `tests/acceptance` | Extension archives, monitor layouts and GTK scenarios | Installed public archive |

Build the agent separately with its existing CJS compiler settings. Keep the
clock and event shims in the guest bundle. The Node provider must work without
Vitest. Keep both sides of the test result contract in the runner package,
with a type-only export for the bridge. The provider owns transport framing.

The stable `runCinnamon` export and Python driver can stay together in the
public package. A separate protocol package adds little while there is one
provider. The two extensions already have their own repository and consume
the [0.2.0 archive](https://github.com/J3m5/vitest-cinnamon/releases/tag/v0.2.0).

## What the packaging probe established

A disposable workspace used pnpm 12.30.1, the compiled Node provider and
the real CJS agent. The public entry point exported only `nested`. Each
candidate was packed with `pnpm pack`, then installed via a local tarball
in a separate consumer with `pnpm install --offline --ignore-scripts`.

| Candidate | Observation |
| --- | --- |
| Private runtime dependency declared as `workspace:*` | Pack wrote version `0.0.1`. Installation failed with `ERR_PNPM_NO_OFFLINE_META` for the private dependency. |
| Private build dependency with compiled files included | Installation succeeded. The consumer launched a nested session and confirmed Wayland, a private bus and keybindings. |

The probe changed the agent path in the temporary build to resolve beside
the provider module. The current host uses `dist/native/agent.js` relative
to the working directory. Use `fileURLToPath(new URL(..., import.meta.url))`
for packaged assets and test a path containing spaces.

This validates the provider packaging strategy. The complete Vite transform,
guest imports, declarations, legacy export and release workflow still need
an end-to-end test from the same archive. Avoid bundling a second copy of
Vitest into the Node host.

## Migration order and acceptance checks

1. Move the provider and agent together. Extract the shared option types
   from `src/session.ts`. Preserve the provider fixture and verify cancellation,
   failure cleanup and the absence of real bus access from a clean consumer.
2. Extract the runner. Replace source-tree paths in the Vite transform with
   module-relative assets. Inject the desktop options from the test project
   to remove the bridge import of `native/acceptance/config.ts`. Preserve
   watch mode, filtering, hook order and TypeScript failure locations.
3. Move packaging into the public package. Have the root run the filtered
   build and pack tasks. Update `scripts/check-package.py`, tag validation,
   the CI artifact path and the manifest comparison in `.mise/tasks/ci/local`.
   Check all workspace manifests and the shared lockfile in the detached
   worktree. Retain the current pnpm supply-chain policy and hk checks.
4. Test both exports from a clean installation of the same archive. Run the
   two extension ZIPs, external cancellation checks and the expected failure.
   Switch consumers only after a release candidate passes these checks.

If only the folder layout needs to change, separate directories under
`native/` avoid the new packaging work. The workspace becomes worthwhile
when the provider is tested independently and the Node and CJS builds can
enforce their separate dependency boundaries.
