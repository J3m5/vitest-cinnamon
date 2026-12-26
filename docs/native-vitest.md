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
| `mise run test:pool` | Two in-shell tests pass and one is skipped |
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
  registration bridge. A separate shell collects names and skip flags. Vitest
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

The Node side runs Vitest 5.1.2 via Vite+ 1.12.0. The guest registers
`JestChaiExpect` from `@vitest/expect` 5.1.2 on the Chai instance exported by
that package. It initializes matcher state once per isolated shell. Keep this
dependency aligned with the Vitest version used by Vite+.

CJS lacks the DOM constructors used during Chai initialization. The Vite
plugin imports `Event` and `EventTarget` from `event-target-shim` 6.0.2 into
the Chai module only. Check this transform when updating Chai. The display
suite covers identity, ordering, deep equality, containment, negation, thrown
errors and a resolved promise. Always await asynchronous assertions. The
deliberate failure checks the original TypeScript location.

### Runner experiments on Mint 27

We built separate bundles with Vite and evaluated them inside disposable
Cinnamon 6.8 sessions with the existing PID check. The runner probes used
a temporary project outside this repository.

| Probe | Result |
| --- | --- |
| `@vitest/runner@5.1.2` | No matching release in the npm registry |
| `@vitest/runner@4.1.12` | `startTests` returned a pass and an intentional failure after adding AbortController |
| `vite-plus/test/worker` | Bundle initialization accessed the missing Node global `process` |
| `TestRunner` from `vite-plus/test` | Construction requires Vitest worker state |

The v4 probe used `abort-controller@3.0.0` via its ESM distribution. Its
browser entry expects a pre-existing global. A standalone CJS run also
emitted GLib timer cleanup warnings. Keep this probe out of the dependency
graph to avoid coupling v4 task semantics to a v5 host.

The public v5 constructor reached `getWorkerState` after defining the build
mode and supplying DOM events, AbortController and a monotonic clock.
The Node worker state is unavailable in the Cinnamon process.

Use the [Vitest runner API](https://vitest.dev/api/advanced/runner) on the
host. Keep the small in-shell registry for `test`, `test.skip` and dispatch.
A full guest runner would need a supported worker context and module loader.

## Remaining work before distribution

Mocks, snapshots, guest coverage and arbitrary npm imports have not been
qualified. GI declarations cover the APIs used in these experiments.

The release fixtures are specific to these two versions. Keep the existing
Python scenarios in the extension workspace as the independent reference.
Before switching consumers, expose a versioned provider API, test packed
entry points in a clean project and verify failure locations across imported
helpers. Preserve `runCinnamon` until a documented migration is available.
