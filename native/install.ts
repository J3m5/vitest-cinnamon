import { promisify } from "node:util"
import { execFile } from "node:child_process"
import { mkdir, realpath, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import type { CinnamonOptions } from "../src/session.js"

type Archive = NonNullable<CinnamonOptions["archive"]>
const valid = (part: string): boolean => /^[\w@+-][\w@.+-]*$/u.test(part)
export const members = ({ uuid, assets }: Archive): string[] => {
  const files = ["metadata.json", "extension.js", ...assets]
  if (
    !valid(uuid) ||
    new Set(files).size !== files.length ||
    !files.every((file) => file.split("/").every((part) => valid(part)))
  ) {
    throw new Error("Invalid archive member")
  }
  return files.map((file) => `${uuid}/${file}`)
}
// Read exact members to buffers. Never use ZIP paths or permissions for extraction.
// oxlint-disable-next-line typescript/strict-void-return -- Node exposes a custom promisifier.
const unzip = promisify(execFile)
const read = async (...args: readonly string[]): Promise<Buffer> => {
  const { stdout } = await unzip("/usr/bin/unzip", args, {
    env: { LANG: "C" },
    encoding: "buffer",
    timeout: 4000,
    maxBuffer: 4 * 1024 * 1024,
  })
  return stdout
}
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Buffer is passed directly to writeFile.
const write = async (file: string, data: Readonly<Buffer>): Promise<void> => {
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, data, { flag: "wx" })
}
export const install = async (
  work: string,
  archive: Archive
): Promise<void> => {
  const zip = path.resolve(archive.path)
  const listing = await read("-Z1", zip)
  const listed = listing.toString().replace(/\n$/u, "").split("\n")
  const files = members(archive)
  if (
    listed.length !== files.length ||
    !files.every((file) => listed.includes(file))
  ) {
    throw new Error("Unexpected ZIP contents")
  }
  const metadata = await read("-p", zip, `${archive.uuid}/metadata.json`)
  const meta: unknown = JSON.parse(metadata.toString())
  if (
    typeof meta !== "object" ||
    meta === null ||
    !("uuid" in meta) ||
    meta.uuid !== archive.uuid
  ) {
    throw new Error("Archive UUID mismatch")
  }
  const root = path.join(work, "home/.local/share")
  for (const file of files) {
    // oxlint-disable-next-line no-await-in-loop -- Bound unzip to one process at a time.
    const bytes = await read("-p", zip, file)
    // oxlint-disable-next-line no-await-in-loop -- Finish each member before cleanup can run.
    await write(path.join(root, "cinnamon/extensions", file), bytes)
    if (file.startsWith(`${archive.uuid}/locale/`) && file.endsWith(".mo")) {
      // oxlint-disable-next-line no-await-in-loop -- Mirror the verified catalog.
      await write(path.join(root, file.slice(archive.uuid.length + 1)), bytes)
    }
  }
}

export const settings = ({
  monitors,
}: CinnamonOptions): Record<string, string> => {
  if (monitors === undefined) {
    return {}
  }
  if (
    monitors.length === 0 ||
    monitors.length > 4 ||
    monitors.some(
      ({ width, height, scale }) =>
        ![width, height].every(
          (n) => Number.isInteger(n) && n >= 1 && n <= 8192
        ) ||
        !Number.isFinite(scale) ||
        scale < 0.5 ||
        scale > 4
    )
  ) {
    throw new Error("Invalid monitor configuration")
  }
  return {
    CINNAMON_MONITORS: JSON.stringify(monitors),
    MUFFIN_DEBUG_NUM_DUMMY_MONITORS: String(monitors.length),
    MUFFIN_DEBUG_DUMMY_MODE_SPECS: [
      ...new Set(monitors.map((m) => `${m.width}x${m.height}`)),
    ].join(":"),
    MUFFIN_DEBUG_DUMMY_MONITOR_SCALES: monitors.map((m) => m.scale).join(","),
  }
}

export const fixtures = async ({
  files = {},
}: CinnamonOptions): Promise<Record<string, string>> => {
  const entries = await Promise.all(
    Object.entries(files).map(
      async ([name, source]: readonly [string, string]) => {
        if (!valid(name) || name === "agent.js") {
          throw new Error("Invalid fixture name")
        }
        const resolved = await realpath(source)
        const info = await stat(resolved)
        if (!info.isFile()) {
          throw new Error("Expected regular file")
        }
        return [name, resolved] as const
      }
    )
  )
  return Object.fromEntries(entries)
}
