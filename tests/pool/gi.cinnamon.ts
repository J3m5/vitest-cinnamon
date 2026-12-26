import GLib from "gi://GLib?version=2.0"
import Meta from "gi://Meta"
import { expect, test } from "vite-plus/test"

test("imports a versioned GI namespace and the live Muffin API", () => {
  expect(GLib.get_monotonic_time()).toBeGreaterThan(0)
  expect(Meta.is_wayland_compositor()).toBe(true)
})
