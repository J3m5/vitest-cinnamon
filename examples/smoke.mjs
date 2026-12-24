import assert from "node:assert/strict"
import { runCinnamon } from "../src/session.ts"

const result = await runCinnamon("examples/smoke.py")
assert.deepEqual(result, { wayland: true, privateBus: true, keybindings: true })
console.log("Nested Cinnamon is ready")
