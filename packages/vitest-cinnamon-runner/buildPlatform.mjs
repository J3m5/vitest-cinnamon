import { fileURLToPath } from "node:url"
import { build } from "vite-plus"

// Embed only the platform shims. The suite and the runner must share Vitest.
// oxlint-disable-next-line node/no-top-level-await -- This is a standalone ESM build script.
await build({
  configFile: false,
  publicDir: false,
  resolve: {
    alias: {
      "abort-controller": fileURLToPath(
        import.meta.resolve("abort-controller/dist/abort-controller.mjs")
      ),
    },
  },
  build: {
    target: "es2022",
    emptyOutDir: false,
    minify: false,
    rolldownOptions: { output: { minify: true } },
    license: { fileName: "THIRD-PARTY.md" },
    lib: {
      entry: "src/platform.ts",
      formats: ["es"],
      fileName: () => "platform.js",
    },
  },
})
