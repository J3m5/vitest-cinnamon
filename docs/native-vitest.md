# Vitest and native Cinnamon

## Architecture decision, 2026-12-23

Use A for external end-to-end tests and build toward B for native integration
tests. Keep both modes. Version 0.2.0 remains the compatibility reference.
The 0.3.0-rc.1 workspace includes both modes in the test archive.
See the [workspace layout](workspace.md) for build and distribution details.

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

## Run the native integration

Use the repository root on Linux Mint. Install the dependencies described in
the [README](../README.md) and make sure CJS, GTK 3 and `/usr/bin/unzip` are
available. Only run trusted bundles and verified ZIPs. Vite transforms code on
the host and the test runtime has access to the private shell's objects.

| Command | Expected result |
| --- | --- |
| `mise run test:native` | External fixture, failure propagation and cancellation |
| `mise run test:pool` | Six passes and one skip across three files |
| `mise run test:pool:isolated` | Display and private home checks, five passes and one skip |
| `mise run test:pool:failure` | Two expected failures, one pass, exit 1 |
| `mise run test:pool:diagnostics` | Verify error locations and cleanup after filtering, exit 0 |
| `mise run test:pool:interrupt` | Cancel both isolation modes and check cleanup, exit 0 |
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
`mise exec -- pnpm exec vp test --watch --config tests/pool.config.ts display.cinnamon`.
Always select a suite. Running the experimental config without filters includes
the deliberate failures, a test that waits for cancellation, and the tests
requiring external archives.

## Execution and isolation

- A uses the caller's [Vitest fixture](https://vitest.dev/guide/test-context).
  The Node host and CJS agent exchange sequential, versioned requests with IDs.
- B uses a custom `ForksPoolWorker` for the Node side. The Vite plugin bundles
  a suite with its runtime and replaces the module seen by Vitest with a
  registration bridge. Each file gets one shell by default. Hooks, module
  state and desktop mutations persist across selected cases in that file.
  Restore changed settings and close windows in cleanup hooks.
- Set `CINNAMON_ISOLATION=test` for direct Vitest runs that need a fresh desktop
  per case. This adds a collection session and repeats setup and teardown for
  every case. The lifecycle regression deliberately requires both cases in
  file mode. The isolated suite writes a marker to each private home and
  checks that the next case cannot see it. Running that suite in file mode
  deliberately fails the second case.
- The guest runs the selection as one batch during the host's `beforeAll`.
  The host reports results by ID after the batch completes. Compare wall
  times at file level. Per-case host timings measure result handling.
  The agent allows about 30 seconds per command, including a complete batch.
  Use smaller files for slow cases. Retries and fail-fast across the bridge
  are unqualified.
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

## GI imports and source locations

The [compiler](../packages/vite-plugin-cinnamon/README.md) resolves default
`gi://` imports against the shell registry. The GI test imports GLib 2.0 and
checks the live Muffin compositor via Meta. Its ambient declarations are test
fixtures. Consumers should provide declarations for the namespaces they use.

The native pool resolves source map paths relative to the generated map.
The bridge keeps matching project modules in stack order. A helper bundled
outside the host module graph gets an excerpt from the embedded source map.
The diagnostic task checks the direct assertion, the helper assertion and
its caller. Update the expected coordinates if those fixtures move.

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
3. Start `startTests` once and pause in `onCollected`. Send IDs, names and
   skip flags to the host. Resume the same runner with the IDs selected by
   Vitest. Skip inactive suites before hooks run. A worker cleanup listener
   releases a fully filtered session without running any tests.

The pool disables Vitest's disk module cache. A cached transformation of an
unchanged test can embed an outdated guest bundle when its runtime changes.
The plugin still registers imported files for watch mode.

The worker state and `vite-plus/test/internal/browser` exports are private
contracts. The config checks the exact Vitest version before bundling.
Both modes require cancellation and cleanup listeners on the host worker.
The compatibility test simulates an unsupported version. It only proves the
guard rejects that version.
When upgrading, review the upstream tester and rerun both success and
failure checks, the archive scenarios and watch mode. Run `mise run test:pool:diagnostics`
to check the intentional failures after changes to the Eval wrapper.

When probing a bundle with standalone `cjs`, keep a GLib main loop running
until the promise settles and queued callbacks drain. A standalone probe
without the loop crashed on exit after reporting an assertion failure.
The nested Cinnamon shell already runs this loop.

## Cancellation checks on Mint

The interruption task requires Linux `setsid` and `ps`. It runs Vitest in a
separate process session for each mode, waits for a marker written by a
running guest test and invokes `cancelCurrentRun("keyboard-input")`. It checks
that cancellation completes within five seconds and Vitest exits with code 1.
The task succeeds only after checking the reported result, the temporary
profiles and the guest processes in that session.

In file mode, cancellation interrupts the shared `beforeAll` batch. Vitest
reports a failed suite with `RunCancelledError` and skips the pending case.
In test mode, Vitest skips the interrupted case. The worker waits for the
provider to finish removing the profile even when the test ends early.

Direct callers can pass an `AbortSignal` to `nested().session(use, signal)`.
An already aborted signal prevents startup. During execution, the session
rejects with the abort reason after cleanup. The caller must pass the signal
to any independent Node operations it starts inside `use`. These checks cover
cooperative cancellation. A forced kill of the Node host can leave files.

## Limitations

Mocks, snapshots, guest coverage and arbitrary npm imports remain unqualified. GI declarations cover
the APIs used by these tests. The release fixtures target the specified extension versions.
The extension workspace separately checks its Python installer against the built ZIPs.
