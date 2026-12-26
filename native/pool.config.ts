import path from "node:path"
import { fileURLToPath } from "node:url"
import { build, defineConfig } from "vite-plus"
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

const config: ReturnType<typeof defineConfig> = defineConfig({
  plugins: [
    {
      name: "cinnamon-suite",
      enforce: "pre",
      async transform(_source, id): Promise<{ code: string } | undefined> {
        if (!id.endsWith(".cinnamon.ts")) {
          return undefined
        }
        if (version !== "5.1.2") {
          throw new Error(
            `Recheck the CJS worker adapter for Vitest ${version}`
          )
        }
        const entry = path.resolve("native/cinnamon-entry.ts")
        const runtime = path.resolve("native/pool/runtime.ts")
        const built = await build({
          configFile: false,
          define: { "process.env.NODE_ENV": JSON.stringify("test") },
          resolve: {
            alias: {
              "abort-controller": fileURLToPath(
                import.meta
                  .resolve("abort-controller/dist/abort-controller.mjs")
              ),
            },
          },
          publicDir: false,
          logLevel: "error",
          plugins: [
            {
              name: "cinnamon-entry",
              resolveId(key): string | undefined {
                return key === entry ? key : undefined
              },
              load(key): string | undefined {
                return key === entry
                  ? `import {run} from ${JSON.stringify(runtime)};export const execute=(selected)=>run(selected,${JSON.stringify(path.posix.join("/", path.basename(id)))},()=>import(${JSON.stringify(id)}))`
                  : undefined
              },
            },
          ],
          build: {
            target: "es2022",
            minify: false,
            sourcemap: "hidden",
            write: false,
            lib: { entry, name: "CinnamonSuite", formats: ["iife"] },
          },
        })
        const output = Array.isArray(built) ? built[0] : built
        if (output === undefined || !("output" in output)) {
          throw new Error("Missing bundle")
        }
        const chunk = output.output.find((part) => part.type === "chunk")
        if (chunk?.map === undefined || chunk.map === null) {
          throw new Error("Missing Cinnamon source map")
        }
        for (const file of Object.keys(chunk.modules)) {
          if (path.isAbsolute(file) && file !== id) {
            this.addWatchFile(file)
          }
        }
        const bridge = path.resolve("native/pool/bridge.ts")
        return {
          code: `import {register} from ${JSON.stringify(bridge)};await register(${JSON.stringify(chunk.code)},${chunk.map.toString()},${JSON.stringify(id)});`,
        }
      },
    },
  ],
  test: {
    pool,
    include: ["native/pool/*.cinnamon.ts", "native/acceptance/*.cinnamon.ts"],
    // The test module embeds a second build with its own transitive imports.
    // Vitest's disk cache can otherwise replay an obsolete guest protocol.
    fsModuleCache: false,
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
})

export default config
