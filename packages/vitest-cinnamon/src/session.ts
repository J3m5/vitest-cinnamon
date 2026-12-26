import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

import type { CinnamonOptions } from "#nested"

export type { CinnamonOptions, Monitor } from "#nested"

// oxlint-disable-next-line typescript/strict-void-return -- Node exposes a custom promisifier.
const execute = promisify(execFile)

export const runCinnamon = async (
  scenario: string,
  options: CinnamonOptions = {}
): Promise<unknown> => {
  const script = fileURLToPath(new URL("session.py", import.meta.url))
  const { stdout, stderr } = await execute("/usr/bin/python3", [
    "-I",
    "-B",
    script,
    "launch",
    scenario,
    JSON.stringify(options),
  ])
  if (stderr.length > 0) {
    process.stderr.write(stderr)
  }
  return JSON.parse(stdout) as unknown
}
