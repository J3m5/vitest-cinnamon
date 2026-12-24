import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

// oxlint-disable-next-line typescript/strict-void-return -- Node exposes a custom promisifier.
const execute = promisify(execFile)

// Only run trusted scenarios. The temporary desktop is not a security sandbox.
export const runCinnamon = async (scenario: string): Promise<unknown> => {
  const script = fileURLToPath(new URL("session.py", import.meta.url))
  const { stdout } = await execute("/usr/bin/python3", [script, scenario])
  return JSON.parse(stdout) as unknown
}
