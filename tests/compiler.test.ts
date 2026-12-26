import path from "node:path"
import { bundle } from "vite-plugin-cinnamon"
import { expect, test } from "vite-plus/test"

test("compiles one standalone IIFE with a map and watch dependencies", async () => {
  const entry = path.resolve("tests/fixtures/bundle/extension.ts")
  const output = await bundle({ entry, globalName: "ExampleExtension" })
  expect(output.code).toContain("ExampleExtension")
  expect(output.map).toContain("extension.ts")
  expect(output.modules).toContain(entry)
})
test("rejects Node APIs in Cinnamon modules", async () => {
  const entry = path.resolve("tests/fixtures/bundle/invalid.ts")
  await expect(bundle({ entry, globalName: "Invalid" })).rejects.toThrow(
    "Node module unavailable in Cinnamon"
  )
})
