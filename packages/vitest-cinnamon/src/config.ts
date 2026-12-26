import { bundle } from "#compiler"
import type { CinnamonOptions } from "#nested"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { defineConfig } from "vite-plus"
import type { UserConfig } from "vite-plus"
import { ForksPoolWorker, version } from "vite-plus/test/node"
import type { PoolRunnerInitializer } from "vite-plus/test/node"

class CinnamonWorker extends ForksPoolWorker {
  public override readonly name = "cinnamon"
}
const pool: PoolRunnerInitializer = {
  name: "cinnamon",
  createPoolWorker: (options) =>
    new CinnamonWorker({
      ...options,
      env: { ...options.env, CINNAMON_POOL: "nested" },
    }),
}

export interface CinnamonConfig {
  readonly desktop?: CinnamonOptions | ((file: string) => CinnamonOptions)
  readonly isolation?: "file" | "test"
  readonly include?: readonly string[]
}
const runtime = fileURLToPath(new URL("runner/runtime.js", import.meta.url))
const bridge = fileURLToPath(new URL("bridge.js", import.meta.url))

export const cinnamon = (
  options: CinnamonConfig = {}
): ReturnType<typeof defineConfig> => {
  if (version !== "5.1.2") {
    throw new Error(
      `The Cinnamon worker requires Vitest 5.1.2, received ${version}. Check the Vite+ peer version.`
    )
  }
  return defineConfig({
    plugins: [
      {
        name: "cinnamon-suite",
        enforce: "pre",
        async transform(_source, id): Promise<{ code: string } | undefined> {
          if (!id.endsWith(".cinnamon.ts")) {
            return undefined
          }
          const entry = path.resolve(".cinnamon-entry.ts")
          const result = await bundle(
            { entry, globalName: "CinnamonSuite", target: "script" },
            [
              {
                name: "cinnamon-entry",
                config: (): UserConfig => ({
                  // Only the in-memory test bundle needs absolute source locations.
                  build: {
                    rolldownOptions: {
                      output: {
                        sourcemapPathTransform: (
                          source: string,
                          map: string
                        ): string => path.resolve(path.dirname(map), source),
                      },
                    },
                  },
                  define: { "process.env.NODE_ENV": JSON.stringify("test") },
                  resolve: { dedupe: ["vite-plus"] },
                }),
                resolveId(key): string | undefined {
                  return key === entry ? key : undefined
                },
                load(key): string | undefined {
                  return key === entry
                    ? `import {run} from ${JSON.stringify(runtime)};export const execute=(selected)=>run(selected,${JSON.stringify(path.posix.join("/", path.basename(id)))},()=>import(${JSON.stringify(id)}))`
                    : undefined
                },
              },
            ]
          )
          for (const file of result.modules) {
            if (file !== id && file !== entry) {
              this.addWatchFile(file)
            }
          }
          const sources = result.modules.filter(
            (file) =>
              file !== entry &&
              !file.includes("/node_modules/") &&
              path.dirname(file) !== path.dirname(runtime)
          )
          const desktop =
            typeof options.desktop === "function"
              ? options.desktop(id)
              : (options.desktop ?? {})
          return {
            code: `import {register} from ${JSON.stringify(bridge)};await register(${JSON.stringify(result.code)},${result.map},${JSON.stringify(sources)},${JSON.stringify(desktop)},${JSON.stringify(options.isolation ?? "file")});`,
          }
        },
      },
    ],
    test: {
      pool,
      include: [...(options.include ?? ["**/*.cinnamon.ts"])],
      // The test module embeds a second build with its own transitive imports.
      fsModuleCache: false,
      fileParallelism: false,
      testTimeout: 60_000,
      hookTimeout: 60_000,
    },
  })
}
