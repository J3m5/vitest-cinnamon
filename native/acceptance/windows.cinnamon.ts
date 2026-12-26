import { expect, test } from "../pool/runtime.js"
import { enable, roundTrip } from "./probe.js"

test("restores free and tiled GTK windows across reloads", async () => {
  await enable(true)
  const wayland = await roundTrip("wayland", 0, false, false)
  const x11 = await roundTrip("x11", 0, false, false)
  expect(wayland === x11).toBe(false)
  await roundTrip("wayland", 0, true, false)
  await roundTrip("x11", 0, true, false)
  await enable(false)
})
