import { expect, test } from "./runtime.js"

declare const global: { display: { get_n_monitors: () => number } }
test("reads the live Muffin display", () => {
  expect(global.display.get_n_monitors()).toBeGreaterThan(0)
})
test.skip("skipped in the shell", () => {
  throw new Error("never run")
})
