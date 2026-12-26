import { expect, test } from "vite-plus/test"
import { runCinnamon } from "../src/session.js"

test("rejects a fixture that shadows the driver before opening a desktop", async () => {
  await expect(
    runCinnamon("examples/smoke.py", {
      files: { "session.py": "examples/smoke.py" },
    })
  ).rejects.toThrow("Invalid fixture name")
})

test("reports the missing scenario through the public runner", async () => {
  await expect(runCinnamon("missing-scenario.py")).rejects.toThrow(
    "FileNotFoundError"
  )
})
