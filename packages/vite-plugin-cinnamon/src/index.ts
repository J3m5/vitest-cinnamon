import { isBuiltin } from "node:module"
import path from "node:path"
import { build } from "vite-plus"
import type { Plugin, UserConfig } from "vite-plus"

export interface CinnamonBuild {
  readonly entry: string
  readonly globalName: string
  readonly outDir?: string
  readonly target?: "extension" | "script"
}

const giPrefix = "\0cinnamon-gi:"
const giModule = (id: string): string => {
  const match =
    /^gi:\/\/(?<namespace>[A-Z][A-Za-z0-9_]*)(?:\?version=(?<version>\d+(?:\.\d+)*))?$/u.exec(
      id
    )
  if (match?.groups?.["namespace"] === undefined) {
    throw new Error(`Invalid Cinnamon GI import: ${id}`)
  }
  const key = JSON.stringify(match.groups["namespace"])
  if (match.groups["version"] === undefined) {
    return `export default imports.gi[${key}]`
  }
  // CJS scripts use the shell's GI registry. Restore the version on a failed lookup.
  return `const gi = imports.gi
const key = ${key}
const requested = ${JSON.stringify(match.groups["version"])}
const previous = gi.versions[key]
let namespace
try {
  gi.versions[key] = requested
  namespace = gi[key]
  if (namespace.__version__ !== requested) {
    throw new Error("Cannot import " + key + " " + requested + ", already loaded " + namespace.__version__)
  }
} catch (error) {
  if (previous === undefined) delete gi.versions[key]
  else gi.versions[key] = previous
  throw error
}
export default namespace`
}

export const cinnamon = (options: CinnamonBuild): Plugin => ({
  name: "vite-plugin-cinnamon",
  apply: "build",
  enforce: "pre",
  resolveId(id): string | null {
    if (id.startsWith("gi:")) {
      return giPrefix + id
    }
    if (isBuiltin(id)) {
      throw new Error(`Node module unavailable in Cinnamon: ${id}`)
    }
    // oxlint-disable-next-line unicorn/no-null -- Defer resolution to Vite.
    return null
  },
  load(id): string | undefined {
    return id.startsWith(giPrefix)
      ? giModule(id.slice(giPrefix.length))
      : undefined
  },
  config(): UserConfig {
    const extension = options.target !== "script"
    return {
      publicDir: false,
      build: {
        target: "es2022",
        outDir: options.outDir ?? "dist/bundle",
        minify: false,
        sourcemap: "hidden",
        lib: {
          entry: options.entry,
          name: options.globalName,
          formats: ["iife"],
          fileName: () => (extension ? "extension.iife.js" : "script.iife.js"),
        },
      },
    }
  },
})

export interface CinnamonBundle {
  readonly code: string
  readonly map: string
  readonly modules: readonly string[]
}

export const bundle = async (
  options: CinnamonBuild,
  plugins: readonly Plugin[] = []
): Promise<CinnamonBundle> => {
  const built = await build({
    configFile: false,
    logLevel: "error",
    plugins: [cinnamon(options), ...plugins],
    build: { write: false },
  })
  const output = Array.isArray(built) ? built[0] : built
  if (output === undefined || !("output" in output)) {
    throw new Error("Missing Cinnamon bundle")
  }
  const chunks = output.output.filter((part) => part.type === "chunk")
  const [chunk] = chunks
  if (chunks.length !== 1 || chunk?.map === undefined || chunk.map === null) {
    throw new Error("Expected one Cinnamon script with a source map")
  }
  return {
    code: chunk.code,
    map: chunk.map.toString(),
    modules: Object.keys(chunk.modules).filter((file) => path.isAbsolute(file)),
  }
}
