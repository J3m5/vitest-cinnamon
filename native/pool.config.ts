import path from "node:path"
import { fileURLToPath } from "node:url"
import { build, defineConfig } from "vite-plus"
import { ForksPoolWorker } from "vite-plus/test/node"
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
        const entry = path.resolve("native/cinnamon-entry.ts")
        const runtime = path.resolve("native/pool/runtime.ts")
        const built = await build({
          configFile: false,
          publicDir: false,
          logLevel: "error",
          plugins: [
            {
              name: "cinnamon-entry",
              // Only Chai needs these DOM constructors. Keep them local to its module.
              transform(code, key): string | undefined {
                if (!key.endsWith("/node_modules/chai/index.js")) {
                  return undefined
                }
                const shim = fileURLToPath(
                  import.meta.resolve("event-target-shim")
                )
                return `import { Event, EventTarget } from ${JSON.stringify(shim)};\n${code}`
              },
              resolveId(key): string | undefined {
                return key === entry ? key : undefined
              },
              load(key): string | undefined {
                return key === entry
                  ? `import ${JSON.stringify(id)};export {execute} from ${JSON.stringify(runtime)}`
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
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
})

export default config
