import { desktop } from "../acceptance/config.js"
import { SourceMap } from "node:module"
import type { SourceMapPayload } from "node:module"
import { env } from "node:process"
import { beforeAll, test } from "vite-plus/test"
import type { WorkerGlobalState } from "vite-plus/test"
import { nested } from "../host.js"
import type { CinnamonProvider } from "../host.js"

// oxlint-disable-next-line no-underscore-dangle -- Vitest worker teardown also runs for fully filtered files.
declare const __vitest_worker__: WorkerGlobalState
type Decode = (reply: unknown, name: string) => unknown
const decoder =
  (file: string, map: SourceMapPayload): Decode =>
  (reply, name) => {
    if (reply === null || typeof reply !== "object") {
      throw new Error("Invalid suite response")
    }
    if ("error" in reply) {
      const error = new Error(String(reply.error).replace(/^Error: /u, ""))
      if ("stack" in reply) {
        const frames = String(reply.stack)
          .split("\n")
          .flatMap((frame) => {
            const match = / > eval:(?<line>\d+):(?<column>\d+)$/u.exec(frame)
            if (match === null) {
              return []
            }
            const origin = new SourceMap(map).findOrigin(
              Number(match[1]) - 4,
              Number(match[2])
            )
            return "fileName" in origin &&
              origin.fileName.endsWith(file.split("/").at(-1) ?? file)
              ? [
                  `    at ${name} (${file}:${origin.lineNumber}:${origin.columnNumber})`,
                ]
              : []
          })
        error.stack = [
          error.message,
          ...frames.slice(0, 1),
          ...(frames.length === 0 ? [String(reply.stack)] : []),
        ].join("\n")
      }
      throw error
    }
    if (!("value" in reply)) {
      throw new Error("Missing result")
    }
    return reply.value
  }

interface Entry {
  readonly id: string
  readonly name: string
  readonly skipped: boolean
}
const catalog = (list: unknown): Entry[] => {
  if (!Array.isArray(list)) {
    throw new TypeError("Expected test list")
  }
  return list.map((item: unknown) => {
    if (
      item === null ||
      typeof item !== "object" ||
      !("id" in item) ||
      typeof item.id !== "string" ||
      !("name" in item) ||
      typeof item.name !== "string" ||
      !("skipped" in item) ||
      typeof item.skipped !== "boolean"
    ) {
      throw new Error("Invalid test descriptor")
    }
    const { id, name, skipped } = item
    return { id, name, skipped }
  })
}

const report = (rows: unknown, entry: Entry, decode: Decode): void => {
  if (!Array.isArray(rows)) {
    throw new TypeError("Expected native results")
  }
  const row: unknown = rows.find(
    (item: unknown) =>
      typeof item === "object" &&
      item !== null &&
      "id" in item &&
      item.id === entry.id
  )
  if (typeof row !== "object" || row === null || !("state" in row)) {
    throw new Error(`Missing native result for ${entry.name}`)
  }
  if ("error" in row) {
    decode(row, entry.name)
  }
  if (row.state !== "pass") {
    throw new Error(`Incomplete native test: ${entry.name}`)
  }
}

const isolated = async (
  provider: CinnamonProvider,
  bundle: string,
  decode: Decode
): Promise<void> => {
  await provider.session(async (session) => {
    // oxlint-disable-next-line unicorn/no-null -- JSON null requests collection.
    const reply = await session.execute(bundle, null)
    const entries = catalog(decode(reply, "collection"))
    for (const entry of entries) {
      test.skipIf(entry.skipped)(entry.name, async ({ signal }) => {
        await provider.session(async (guest) => {
          report(
            decode(await guest.execute(bundle, entry.id), entry.name),
            entry,
            decode
          )
        }, signal)
      })
    }
  })
}

const shared = async (
  provider: CinnamonProvider,
  bundle: string,
  decode: Decode
): Promise<void> => {
  const collected = Promise.withResolvers<Entry[]>()
  const selection = Promise.withResolvers<string[]>()
  const controller = new AbortController()
  const unsubscribe = __vitest_worker__.onCancel(() => {
    controller.abort()
  })
  const results: { rows?: unknown } = {}
  let waiting = false
  const done = provider.session(async (session) => {
    // oxlint-disable-next-line unicorn/no-null -- JSON null requests collection.
    const collection = await session.execute(bundle, null)
    const list = catalog(decode(collection, "collection"))
    waiting = true
    collected.resolve(list)
    const ids = await selection.promise
    if (ids.length > 0) {
      const reply = await session.execute(
        "const CinnamonSuite = globalThis.cinnamonSelection",
        JSON.stringify(ids)
      )
      results.rows = decode(reply, "suite")
    }
  }, controller.signal)
  __vitest_worker__.onCleanup(async () => {
    unsubscribe()
    // A fully filtered file never enters beforeAll. Other errors already reach Vitest.
    if (waiting) {
      selection.resolve([])
      await done
    }
  })
  const entries = await Promise.race([collected.promise, done])
  if (entries === undefined) {
    throw new Error("Session ended before collection")
  }
  // oxlint-disable-next-line no-empty-pattern -- Vitest parses the fixture parameter before passing the suite.
  beforeAll(async ({}, suite) => {
    const ids = entries.flatMap((entry, index) => {
      const task = suite.tasks[index]
      if (task?.name !== entry.name) {
        throw new Error("Native suite order changed")
      }
      return task.mode === "run" || task.mode === "queued" ? [entry.id] : []
    })
    waiting = false
    selection.resolve(ids)
    await done
  })
  for (const entry of entries) {
    test.skipIf(entry.skipped)(entry.name, () => {
      report(results.rows, entry, decode)
    })
  }
}

export const register = async (
  bundle: string,
  map: SourceMapPayload,
  file: string
): Promise<void> => {
  if (env["CINNAMON_POOL"] !== "nested") {
    throw new Error("Cinnamon pool required")
  }
  const isolation = env["CINNAMON_ISOLATION"] ?? "file"
  if (isolation !== "file" && isolation !== "test") {
    throw new Error("Expected CINNAMON_ISOLATION=file or test")
  }
  const provider = nested(desktop(file))
  const decode = decoder(file, map)
  const run = isolation === "test" ? isolated : shared
  await run(provider, bundle, decode)
}
