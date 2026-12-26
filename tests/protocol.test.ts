import {
  fixtures,
  members,
  settings,
} from "../packages/cinnamon-nested/src/install.js"
import { expect, test } from "vite-plus/test"
import { parseStatus } from "../packages/cinnamon-nested/src/protocol.js"

test("refuses incomplete or malformed CJS status messages", () => {
  for (const frame of [
    false,
    {},
    { wayland: true, privateBus: "true", keybindings: true },
  ]) {
    expect(() => parseStatus(frame)).toThrow("Invalid status")
  }
})

test("rejects unsafe ZIP layouts and invalid virtual monitors", () => {
  const base = { path: "unused", uuid: "demo@local" }
  for (const assets of [
    ["extension.js"],
    ["../other"],
    ["foo//bar"],
    ["*.json"],
  ]) {
    expect(() => members({ ...base, assets })).toThrow("Invalid archive member")
  }
  expect(() =>
    settings({ monitors: [{ width: 1280, height: 720, scale: Number.NaN }] })
  ).toThrow("Invalid monitor")
})

test("allows only explicit files and protects the guest entry point", async () => {
  await expect(
    fixtures({ files: { "agent.js": "package.json" } })
  ).rejects.toThrow("Invalid fixture")
  await expect(
    fixtures({ files: { "../path": "package.json" } })
  ).rejects.toThrow("Invalid fixture")
  await expect(fixtures({ files: { source: "packages" } })).rejects.toThrow(
    "regular file"
  )
  expect(
    Object.keys(await fixtures({ files: { manifest: "package.json" } }))
  ).toEqual(["manifest"])
})
