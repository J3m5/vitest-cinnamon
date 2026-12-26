import assert from "node:assert/strict"
import { runCinnamon } from "vitest-cinnamon"

const scenario = process.argv[2] ?? "examples/smoke.py"
// oxlint-disable-next-line node/no-top-level-await -- Standalone ESM example.
const result = await runCinnamon(scenario)
if (scenario === "examples/smoke.py") {
  assert.deepEqual(result, {
    wayland: true,
    privateBus: true,
    keybindings: true,
  })
}
console.log(result)
