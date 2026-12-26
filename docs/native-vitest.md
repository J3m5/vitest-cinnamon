# Vitest and native Cinnamon

## Decision for the prototype

Keep one session implementation behind two integration points. These are working
names for the migration. The existing 0.2.0 tarball remains the compatibility
reference. The native experiment is local to this checkout and excluded from
the package.

| Stage | Test body and assertions | Session owner | Code in the private desktop |
| --- | --- | --- | --- |
| 0.2.0 | Vitest on Node checks the final result | Python launcher | Python scenario and Cinnamon |
| A, first usable integration | Vitest on Node calls typed operations | Test fixture | CJS agent and Cinnamon |
| B, target to evaluate | Vitest project with a dedicated runner | Worker with per-test isolation | CJS agent, Cinnamon and optional native test modules |

Start with A. Build B on the same host and message contract. Keep a Node
worker for Vitest collection, transforms and reporting until a separate
experiment proves collection, assertions and failures work in CJS itself.
Running a CJS agent in a separate process does not place tests inside the
Cinnamon shell. Shell operations still cross the private bus.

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

## Migration gates

1. Separate fixture binding from host lifecycle. Add request IDs, schema
   versions, cancellation, bounded errors and tests for a dead guest.
   Verify the socket type and create GTK clients on the private display.
2. Bring over ZIP content and UUID checks, explicit read-only fixtures,
   translations, settings and virtual monitor configuration. Maintain
   rejection tests for invalid archives before installing any extension.
3. Repeat Window Memory's GTK placement, tiling and mixed-scale reloads,
   and Locked Power's private logind assertions. Compare with the Python
   baseline on identical public ZIPs. Never suspend the workstation.
4. Prototype a [custom pool](https://vitest.dev/guide/advanced/pool) in a
   separate Vitest project. Map worker start, messages, cancellation and
   stop to the shared lifecycle. Verify watch reruns, failure locations,
   skipped tests, timeouts and cleanup. Keep one desktop per test until
   state reset across tests is demonstrated.
5. Evaluate native module execution with a bundled CJS test, source maps,
   result forwarding and deliberate assertion failure. Avoid coupling CJS
   to browser DOM APIs or unsupported Vitest internals. Keep fixtures usable
   if the guest cannot host the full runner.

Publish a new API only after parity and clean consumer tests. Preserve
`runCinnamon` for existing users until a documented migration is available.
