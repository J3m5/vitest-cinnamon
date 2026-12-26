# vite-plugin-cinnamon

Build a Cinnamon JavaScript IIFE with Vite+ 1.12.0. Use this plugin in
`vite.config.ts` and run `vp build` from the extension directory.

```ts
import { defineConfig } from "vite-plus"
import { cinnamon } from "vite-plugin-cinnamon"

export default defineConfig({
  plugins: [cinnamon({ entry: "src/extension.ts", globalName: "WindowMemory" })],
})
```

The default output is `dist/bundle/extension.iife.js` with a separate source
map. Keep the loader, metadata, translations and ZIP assembly in the extension
project. Use `target: "script"` for a standalone script. The `bundle` function
returns the code, map and watched module paths in memory. Node built-ins
are rejected. Cinnamon GI objects are available through the shell globals.
