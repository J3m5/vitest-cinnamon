import { desktop } from "../acceptance/config.js"
import { SourceMap } from "node:module"
import type { SourceMapPayload } from "node:module"
import { env } from "node:process"
import { test } from "vite-plus/test"
import { nested } from "../host.js"

export const register = async (
  bundle: string,
  map: SourceMapPayload,
  file: string
): Promise<void> => {
  if (env["CINNAMON_POOL"] !== "nested") {
    throw new Error("Cinnamon pool required")
  }
  const provider = nested(desktop(file))
  const invoke = async (
    id: string | null,
    name: string,
    signal?: AbortSignal
  ): Promise<unknown> => {
    let result: unknown = false
    await provider.session(async (session) => {
      const reply = await session.execute(bundle, id)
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
      result = reply.value
    }, signal)
    return result
  }
  // oxlint-disable-next-line unicorn/no-null -- JSON null requests collection.
  const list = await invoke(null, "collection")
  if (!Array.isArray(list)) {
    throw new TypeError("Expected test list")
  }
  for (const item of list as unknown[]) {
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
    test.skipIf(skipped)(name, async ({ signal }) => {
      if ((await invoke(id, name, signal)) !== true) {
        throw new Error("Incomplete native test")
      }
    })
  }
}
