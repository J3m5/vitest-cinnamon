import { expect, test } from "vite-plus/test"
import { checkMonitor } from "./helpers/monitor.js"

declare const global: { display: { get_n_monitors: () => number } }
test("intentional monitor failure", () => {
  expect(global.display.get_n_monitors()).toBe(-1)
})

test("still executes the next case", () => {
  expect(global.display.get_n_monitors()).toBe(1)
})

test("intentional failure inside an imported helper", () => {
  checkMonitor(global.display.get_n_monitors())
})
