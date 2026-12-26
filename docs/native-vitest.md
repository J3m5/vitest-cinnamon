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

## What runs today

Run `mise run test:native` from the repository root on Mint. This compiles the
agent with no Node ambient types and runs the native tests via Vite+.
The regular suite checks protocol validation without opening a desktop.

1. The [Vitest fixture](https://vitest.dev/guide/test-context) uses the caller's
   test instance. The host owns the temporary directory and Bubblewrap process.
2. The guest sees a fresh home, runtime directory, software display and private
   bus. It checks the shell's home, bus and display before accepting requests.
3. The host waits for `CINNAMON:ready`. Each `status` line receives one
   prefixed JSON response. Only sequential calls are supported. The agent
   evaluates fixed queries. The caller cannot submit arbitrary shell code.
4. Closing the fixture ends the guest and removes the private directory,
   including when the test throws. The process lifetime limit is 50 seconds.

The prototype only queries session status. GI declarations cover the small
surface used here. Replace them with verified GIR types before broadening it.
Keep the native entry points internal until the protocol stabilizes.

The current fixture implements part of A. Its CJS agent runs in a separate
process and asks Cinnamon to evaluate fixed queries. The test and assertions
still execute in Node. A custom pool that only forwards these queries would
also remain in A.

## Migration gates

1. Extract the shared provider, session lifecycle and typed transport.
   Keep the private desktop boundary and exercise cleanup after guest failure.
2. Prototype B before expanding A. Use a dedicated Vitest project and a single
   bundled test. Read `global.display.get_n_monitors()` directly in the shell
   and assert a positive count there. Deliberately fail a second assertion.
   Require Vitest to identify both tests, map the failure to its TypeScript
   line and exit with a failure status. Check that the test and Cinnamon
   share the same process, then repeat after a watch rerun.
3. Validate request IDs, protocol versions, cancellation, timeout handling,
   skipped tests and bounded errors. Keep one desktop per test until reset
   across tests is demonstrated. Document any Vitest runtime incompatibility.
4. Restore ZIP validation, explicit read-only fixtures, translations, settings,
   virtual monitors and GTK clients. Compare Window Memory and Locked Power
   against the Python baseline using the same public ZIPs. Simulate logind
   on the private bus and never suspend the workstation.

Publish a new API only after parity and clean consumer tests. Preserve
`runCinnamon` for existing users until a documented migration is available.
