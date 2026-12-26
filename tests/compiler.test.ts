import { runInNewContext } from "node:vm"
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

const compileImport = async (uri: string): Promise<string> => {
  const entry = path.resolve("virtual-gi.ts")
  const output = await bundle({ entry, globalName: "ExampleGI" }, [
    {
      name: "fixture",
      resolveId: (id: string): string | undefined =>
        id === entry ? id : undefined,
      load: (id: string): string | undefined =>
        id === entry
          ? `import Library from ${JSON.stringify(uri)}; export default Library`
          : undefined,
    },
  ])
  return output.code
}

test("resolves GI modules from the host registry and rolls back version conflicts", async () => {
  const versions = { GLib: "2.0" }
  const GLib = { __version__: "2.0" }
  const scope = { imports: { gi: { GLib, versions } } }
  const unversioned = await compileImport("gi://GLib")
  const versioned = await compileImport("gi://GLib?version=2.0")
  const conflicting = await compileImport("gi://GLib?version=9.0")
  expect(runInNewContext(`${unversioned};ExampleGI`, scope)).toBe(GLib)
  expect(runInNewContext(`${versioned};ExampleGI`, scope)).toBe(GLib)
  expect(() => {
    runInNewContext(conflicting, scope)
  }).toThrow("already loaded 2.0")
  expect(versions.GLib).toBe("2.0")
})

test.each([
  "gi://",
  "gi://versions",
  "gi://GLib?version=2.0&version=3.0",
  "gi://GLib?other=1",
])("rejects malformed or reserved GI imports %s", async (uri) => {
  await expect(compileImport(uri)).rejects.toThrow("Invalid Cinnamon GI import")
})
