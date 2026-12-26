import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { access, readdir } from "node:fs/promises"
import { promisify } from "node:util"
import { tmpdir } from "node:os"
import path from "node:path"
import { env, stdout as output, pid } from "node:process"
import { setTimeout as pause } from "node:timers/promises"
import { createVitest } from "vite-plus/test/node"

// The task starts this runner in its own Linux session and temporary directory.
// oxlint-disable-next-line typescript/strict-void-return -- Node exposes a custom promisifier.
const exec = promisify(execFile)
const processes = async (): Promise<string[]> => {
  const { stdout } = await exec("ps", ["--sid", String(pid), "-o", "comm="])
  return stdout.trim().split("\n")
}
const profiles = async (): Promise<string[]> => {
  const names = await readdir(tmpdir())
  return names.filter((name) => name.startsWith("vitest-cinnamon-native-"))
}
const started = async (): Promise<boolean> => {
  const [name] = await profiles()
  if (name === undefined) {
    return false
  }
  try {
    await access(path.join(tmpdir(), name, "started"))
    return true
  } catch {
    return false
  }
}
const waitForGuest = async (): Promise<void> => {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    // oxlint-disable-next-line no-await-in-loop -- Poll the private profile for the guest marker.
    if (await started()) {
      return
    }
    // oxlint-disable-next-line no-await-in-loop -- Wait for execution inside Cinnamon, not collection.
    await pause(100)
  }
  throw new Error("The Cinnamon test did not start")
}

const guests = ["bwrap", "Xvfb", "dbus-daemon", "cjs", "cinnamon"]
const checkCleanup = async (): Promise<void> => {
  assert.deepEqual(await profiles(), [])
  const after = await processes()
  assert.deepEqual(
    after.filter((name) => guests.includes(name)),
    []
  )
}

const checkGuest = async (): Promise<void> => {
  await waitForGuest()
  const before = await processes()
  for (const guest of guests) {
    assert.ok(before.includes(guest), `Missing ${guest} before cancellation`)
  }
}

const verify = async (): Promise<void> => {
  const runner = await createVitest({
    config: "tests/pool.config.ts",
    watch: false,
  })
  try {
    const running = runner.start(["interrupt.cinnamon"])
    await checkGuest()
    const start = performance.now()
    await runner.cancelCurrentRun("keyboard-input")
    const elapsed = performance.now() - start
    assert.ok(elapsed < 5000, `Cancellation took ${elapsed} ms`)
    const result = await running
    assert.deepEqual(result.unhandledErrors, [])
    assert.equal(result.testModules.length, 1)
    const [suite] = result.testModules
    assert.ok(suite !== undefined)
    if (env["CINNAMON_ISOLATION"] === "file") {
      assert.equal(suite.state(), "failed")
      assert.deepEqual(
        suite
          .errors()
          .map(
            (error: { readonly message?: string | undefined }) => error.message
          ),
        ["Cinnamon run cancelled"]
      )
    } else {
      assert.deepEqual(suite.errors(), [])
    }
    assert.equal([...suite.children.allTests("skipped")].length, 1)
  } finally {
    await runner.close()
  }
  await checkCleanup()
}

// oxlint-disable-next-line node/no-top-level-await -- Standalone Node ESM test driver.
await verify()
output.write("Desktop cleanup verified\n")
