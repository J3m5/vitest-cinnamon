import { copyFile, mkdir } from "node:fs/promises"

// Stage only the runtime files consumed by the public package.
const copy = async (
  entry: string,
  folder: string,
  files: readonly string[]
): Promise<void> => {
  const target = new URL(`dist/${folder}/`, import.meta.url)
  await mkdir(target, { recursive: true })
  await Promise.all(
    files.map(async (file) => {
      await copyFile(new URL(file, entry), new URL(file, target))
    })
  )
}
const typed = (...names: readonly string[]): string[] =>
  names.flatMap((name) => [`${name}.js`, `${name}.d.ts`])
// oxlint-disable-next-line node/no-top-level-await -- This is a standalone ESM build script.
await Promise.all([
  copy(import.meta.resolve("cinnamon-nested"), "nested", [
    "agent.js",
    ...typed("host", "install", "options", "protocol"),
  ]),
  copy(import.meta.resolve("vite-plugin-cinnamon"), "compiler", typed("index")),
  copy(import.meta.resolve("vitest-cinnamon-runner"), "runner", [
    "runtime.js",
    "platform.js",
    "THIRD-PARTY.md",
  ]),
])
// oxlint-disable-next-line node/no-top-level-await -- Copy after the destination exists.
await copyFile("src/session.py", "dist/session.py")
