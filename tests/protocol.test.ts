import { expect, test } from "vite-plus/test"
import { parseStatus } from "../native/protocol.js"

test("refuses incomplete or malformed CJS status messages", () => {
  for (const frame of [
    false,
    {},
    { wayland: true, privateBus: "true", keybindings: true },
  ]) {
    expect(() => parseStatus(frame)).toThrow("Invalid status")
  }
})
