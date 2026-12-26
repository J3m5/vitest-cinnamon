import { expect, test } from "../pool/runtime.js"
import { enable, roundTrip } from "./probe.js"

declare const global: {
  display: {
    get_monitor_name: (n: number) => string
    get_monitor_geometry: (n: number) => { width: number }
  }
}
test("restores both outputs at 125% and 100% in Muffin", async () => {
  const { display } = global
  expect(display.get_monitor_name(0)).toBe(display.get_monitor_name(1))
  expect(display.get_monitor_geometry(0).width).toBe(2048)
  expect(display.get_monitor_geometry(1).width).toBe(3840)
  await enable(true)
  await roundTrip("wayland", 1, false, true)
  await roundTrip("wayland", 0, false, true)
  await roundTrip("x11", 1, false, true)
  await roundTrip("x11", 0, false, true)
  await enable(false)
})
