import { expect, test } from "vite-plus/test"

declare const global: { display: { get_n_monitors: () => number } }
test("intentional monitor failure", () => {
  expect(global.display.get_n_monitors()).toBe(-1)
})

test("still executes the next case", () => {
  expect(global.display.get_n_monitors()).toBe(1)
})
