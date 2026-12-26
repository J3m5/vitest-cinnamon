# vitest-cinnamon

Use `runCinnamon` from the package root for existing Python scenarios.
Use `nested` from `vitest-cinnamon/nested` for direct access to an isolated
session. Both exports work without Vite+.

For native tests, install Vite+ 1.12.0 alongside this archive. Save this
configuration as `vitest.config.ts` and run `vp test run --config vitest.config.ts`.

```ts
import { cinnamon } from "vitest-cinnamon/config"

export default cinnamon({ isolation: "file" })
```

Each `*.cinnamon.ts` file runs inside a private nested desktop. Import
`test` and `expect` from `vite-plus/test`. Use `isolation: "test"` for a fresh
desktop per test. Only run trusted suites. The native integration depends on
private Vitest 5.1.2 APIs. See the [project](https://github.com/J3m5/vitest-cinnamon)
for Linux dependencies and limitations.

Native suites can use a default import such as
`import GLib from "gi://GLib?version=2.0"` with matching project declarations.
Mapped errors include the local helper and calling suite. The config checks
the Vitest version before starting a desktop. The nested provider and
`runCinnamon` remain independent of this check.
