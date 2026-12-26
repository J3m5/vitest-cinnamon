import { expect, test } from "vite-plus/test"
import { nested } from "vitest-cinnamon/nested"
import { runCinnamon } from "vitest-cinnamon"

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

test("pre-cancelled sessions do not read fixtures or start a desktop", async () => {
  const reason = new Error("no desktop requested")
  const provider = nested({ files: { "agent.js": "package.json" } })
  await expect(
    provider.session(() => {
      throw new Error("Unexpected desktop")
    }, AbortSignal.abort(reason))
  ).rejects.toBe(reason)
})
