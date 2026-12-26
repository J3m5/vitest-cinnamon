/// <reference lib="es2024.promise" />
import { SourceMap } from "node:module"
import type { SourceMapPayload } from "node:module"
import { env } from "node:process"
import { beforeAll, test } from "vite-plus/test"
import type { WorkerGlobalState } from "vite-plus/test"
import { nested } from "#nested"
import type { CinnamonOptions, CinnamonProvider } from "#nested"

// oxlint-disable-next-line no-underscore-dangle -- Vitest worker teardown also runs for fully filtered files.
declare const __vitest_worker__: WorkerGlobalState
type Decode = (reply: unknown, name: string) => unknown
const decoder =
  (sources: readonly string[], map: SourceMapPayload): Decode =>
  (reply, name) => {
    if (reply === null || typeof reply !== "object") {
      throw new Error("Invalid suite response")
    }
    if ("error" in reply) {
      const error = new Error(String(reply.error).replace(/^Error: /u, ""))
      if ("stack" in reply) {
        const sourceMap = new SourceMap(map)
        const frames = String(reply.stack)
          .split("\n")
          .flatMap((frame) => {
            const match = / > eval:(?<line>\d+):(?<column>\d+)$/u.exec(frame)
            if (match === null) {
              return []
            }
            const origin = sourceMap.findOrigin(
              // The agent adds four lines before the IIFE in Cinnamon Eval.
              Number(match[1]) - 4,
              Number(match[2])
            )
            return "fileName" in origin && sources.includes(origin.fileName)
              ? [origin]
              : []
          })
        // Vitest only previews modules in its host graph. Helpers are bundled separately.
        const [first] = frames
        if (first !== undefined && !first.fileName.endsWith(".cinnamon.ts")) {
          const content =
            map.sourcesContent[map.sources.indexOf(first.fileName)]
          const line = content?.split("\n")[first.lineNumber - 1]
          if (line !== undefined) {
            Object.assign(error, { codeFrame: `${first.lineNumber} | ${line}` })
          }
        }
        error.stack = [
          error.message,
          ...frames.map(
            (origin) =>
              `    at ${name} (${origin.fileName}:${origin.lineNumber}:${origin.columnNumber})`
          ),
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

class RunCancelledError extends Error {
  public override readonly name = "RunCancelledError"
}

// Vitest may finish a cancelled test before its async body has unwound.
// Keep the worker alive until Bubblewrap exits and the private home is gone.
const workerProvider = (desktop: CinnamonOptions): CinnamonProvider => {
  const provider = nested(desktop)
  const controller = new AbortController()
  const active = new Set<Promise<void>>()
  const unsubscribe = __vitest_worker__.onCancel(() => {
    controller.abort(new RunCancelledError("Cinnamon run cancelled"))
  })
  __vitest_worker__.onCleanup(async () => {
    unsubscribe()
    await Promise.allSettled(active)
  })
  return {
    session: async (use, signal): Promise<void> => {
      const cancellation =
        signal === undefined
          ? controller.signal
          : AbortSignal.any([controller.signal, signal])
      const session = provider.session(use, cancellation)
      active.add(session)
      try {
        await session
      } finally {
        active.delete(session)
      }
    },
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
  })
  __vitest_worker__.onCleanup(async () => {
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
    // Never let an interrupted batch look like a successful beforeAll.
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
  sources: readonly string[],
  desktop: CinnamonOptions,
  isolation: string
): Promise<void> => {
  if (env["CINNAMON_POOL"] !== "nested") {
    throw new Error("Cinnamon pool required")
  }
  if (isolation !== "file" && isolation !== "test") {
    throw new Error("Expected CINNAMON_ISOLATION=file or test")
  }
  if (
    // oxlint-disable-next-line unicorn/no-typeof-undefined -- A missing injected global would throw on direct access.
    typeof __vitest_worker__ === "undefined" ||
    typeof __vitest_worker__.onCancel !== "function" ||
    typeof __vitest_worker__.onCleanup !== "function"
  ) {
    throw new TypeError("Missing Vitest worker cancellation or cleanup support")
  }
  const provider = workerProvider(desktop)
  const decode = decoder(sources, map)
  const run = isolation === "test" ? isolated : shared
  await run(provider, bundle, decode)
}
