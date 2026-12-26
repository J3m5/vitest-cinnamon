import { expect, test } from "vite-plus/test"

declare const imports: {
  gi: {
    GLib: {
      get_home_dir: () => string
      file_set_contents: (file: string, value: string) => boolean
      file_test: (file: string, flags: number) => boolean
      FileTest: { EXISTS: number }
    }
  }
}

// Both cases write the same file. A shared desktop must fail the second check.
const checkHome = (): void => {
  const { GLib } = imports.gi
  const home = GLib.get_home_dir()
  expect(home).toBe("/tmp/session/home")
  const marker = `${home}/isolation-marker`
  expect(GLib.file_test(marker, GLib.FileTest.EXISTS)).toBe(false)
  expect(GLib.file_set_contents(marker, "present")).toBe(true)
  expect(GLib.file_test(marker, GLib.FileTest.EXISTS)).toBe(true)
}

test("starts in a clean private home", checkHome)
test("cannot see another test's files", checkHome)
