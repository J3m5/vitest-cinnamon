import { expect, test } from "./runtime.js"

declare const global: { display: { get_n_monitors: () => number } }
test("intentional monitor failure", () => {
  expect(global.display.get_n_monitors()).toBe(-1)
})
