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

## GI imports

Use default imports for namespaces available in the Cinnamon process.

```ts
import GLib from "gi://GLib?version=2.0"
import Meta from "gi://Meta"
```

The plugin resolves these specifiers to the host's GI registry. A numeric
version is optional. A failed version request restores the previous registry
setting. TypeScript projects supply their own declarations matching the
specifier, including any version query. The compiler does not install typelibs.
