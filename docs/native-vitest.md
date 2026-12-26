# Vitest and native Cinnamon

## Architecture decision, 2026-12-23

Use A for external end-to-end tests and build toward B for native integration
tests. Keep both modes. Version 0.2.0 remains the compatibility reference.
The current experiment is excluded from the published package.

| Mode | Test body and assertions | Session control |
| --- | --- | --- |
| 0.2.0 | Node checks a Python scenario's final result | Python launcher |
| A, external | Vitest on Node drives Cinnamon through typed commands | Fixture and Cinnamon provider |
| B, final target | CJS inside the nested Cinnamon shell, alongside the extension | Custom pool and Cinnamon provider |

### How B follows [Vitest Browser](https://vitest.dev/guide/browser/)

- Vitest on Node schedules files and reports results. A
  [custom pool](https://vitest.dev/guide/advanced/pool) connects Vitest to the
  Cinnamon runtime through `PoolRunnerInitializer` and `PoolWorker`.
- A Vite plugin transforms and bundles tests for CJS. The worker transfers
  the bundle, run requests and cancellation over a private protocol.
- Both modes use a `CinnamonProvider` to start, check and close the isolated
  desktop. Start with `nested()`. A real desktop would require a separate,
  explicitly selected provider. The browser-specific `openPage` API has no
  role in the Cinnamon provider.
- The in-shell runtime collects and executes tests and evaluates assertions
  against live objects such as `global.display`. It returns test events,
  failures and source locations to Vitest. Native objects stay in Cinnamon.

## Run the prototype

Use the repository root on Linux Mint. Install the dependencies described in
the [README](../README.md) and make sure CJS, GTK 3 and `/usr/bin/unzip` are
available. Only run trusted bundles and verified ZIPs. Vite transforms code on
the host and the test runtime has access to the private shell's objects.

| Command | Expected result |
| --- | --- |
| `mise run test:native` | External fixture, failure propagation and cancellation |
| `mise run test:pool` | Three in-shell tests pass and one is skipped |
| `mise run test:pool:failure` | Intentional failure, exit 1, original TypeScript assertion location |
| `mise run test:extensions` | Three native integration tests using the two ZIPs below |
| `mise run quality:project` | Non-graphical checks including protocol and archive validation |

Download
[Window Memory 0.2.0](https://github.com/J3m5/cinnamon-extensions/releases/tag/window-memory/v0.2.0)
and
[Locked Power 1.0.0](https://github.com/J3m5/cinnamon-extensions/releases/tag/locked-power/v1.0.0).
Keep each ZIP and its matching SHA256SUMS in a separate directory and run
`sha256sum --check SHA256SUMS` in each. Set the paths before running the suite.

```sh
export WINDOW_MEMORY_ZIP=/path/to/window-memory-v0.2.0.zip
export LOCKED_POWER_ZIP=/path/to/cinnamon-locked-power-v1.0.0.zip
mise run test:extensions
```

For watch mode, compile the agent with `mise run test:pool` first, then run
`mise exec -- pnpm exec vp test --watch --config native/pool.config.ts display.cinnamon`.
Always select a suite. Running the experimental config without filters includes
the deliberate failure and the tests requiring external archives.

## Execution and isolation

- A uses the caller's [Vitest fixture](https://vitest.dev/guide/test-context).
  The Node host and CJS agent exchange sequential, versioned requests with IDs.
- B uses a custom `ForksPoolWorker` for the Node side. The Vite plugin bundles
  a suite with its runtime and replaces the module seen by Vitest with a
  registration bridge. A separate shell collects IDs, names and skip flags. Vitest
  schedules the resulting cases and runs each selected case in a fresh shell.
  Module initialization repeats during execution. Avoid side effects there.
- The agent checks the shell's home, private bus, display and process ID before
  dispatch. The suite runs via Cinnamon's D-Bus Eval method. Promise results
  are polled from the agent, so the shell can process input and redraws.
  Assertion failures carry a CJS stack mapped to the TypeScript test file.
- Bubblewrap isolates the process tree, network, displays and buses. The host
  copies only validated ZIP members into a temporary home. Both modes use
  software rendering. A guest has a 50-second lifetime limit. Cancellation
  terminates the guest and the host removes its temporary directory.
- Window Memory exercises separate GTK clients for Wayland and XWayland,
  reload, placement, quarter tiles and two identically named monitors at
  125% and 100%. Locked Power uses a private logind substitute. Only the
  request and keyboard behavior are tested. The host never suspends.

## Reusing Vitest inside CJS

The host and guest use Vitest 5.1.2 through Vite+ 1.12.0. Import `test`,
`describe`, `beforeEach` and `expect` from `vite-plus/test` in guest suites.
The display suite checks duplicate leaf names, a hook, assertion counts,
a skipped test, native values and asynchronous matchers.

The adapter follows the Vitest Browser
[worker state](https://github.com/vitest-dev/vitest/blob/v5.1.2/packages/browser/src/client/tester/state.ts)
and
[runner](https://github.com/vitest-dev/vitest/blob/v5.1.2/packages/browser/src/client/tester/runner.ts)
in three steps.

1. Supply missing events, cancellation primitives and a monotonic GLib clock
   in the disposable shell. The browser entry of `abort-controller` assumes
   a global constructor, so the bundle selects its ESM implementation.
2. Install a minimal `__vitest_worker__` before constructing a
   [TestRunner](https://vitest.dev/api/advanced/runner) subclass. Its
   `importFile` loads the bundled suite after Vitest starts collection.
   The adapter bypasses snapshot and tracing services.
3. Call `collectTests` to enumerate cases. The Node bridge registers each
   case under its full suite name. For execution, `startTests` receives
   one task ID in a fresh shell. The selected case must report a pass.
   Hooks such as `beforeAll` therefore run once per selected case.

The worker state and `vite-plus/test/internal/browser` exports are private
contracts. The plugin checks the exact Vitest version before bundling.
When upgrading, review the upstream tester and rerun both success and
failure checks, the archive scenarios and watch mode. The deliberate
failure should resolve to `native/pool/failure.cinnamon.ts:5:43`.

When probing a bundle with standalone `cjs`, keep a GLib main loop running
until the promise settles and queued callbacks drain. A standalone probe
without the loop crashed on exit after reporting an assertion failure.
The nested Cinnamon shell already runs this loop.

## Remaining work before distribution

Mocks, snapshots, guest coverage and arbitrary npm imports have not been
qualified. GI declarations cover the APIs used in these experiments.

The release fixtures are specific to these two versions. Keep the existing
Python scenarios in the extension workspace as the independent reference.
Before switching consumers, expose a versioned provider API, test packed
entry points in a clean project and verify failure locations across imported
helpers. Preserve `runCinnamon` until a documented migration is available.
