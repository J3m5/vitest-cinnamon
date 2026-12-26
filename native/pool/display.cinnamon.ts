import { expect, test } from "./runtime.js"

declare const global: { display: { get_n_monitors: () => number } }
test("reads the live Muffin display", () => {
  expect(global.display.get_n_monitors()).toBeGreaterThan(0)
})
test.skip("skipped in the shell", () => {
  throw new Error("never run")
})

test("uses Vitest matchers on native values and promises", async () => {
  const count = global.display.get_n_monitors()
  expect({ monitors: [count] }).toEqual({ monitors: [1] })
  expect([count]).toContain(1)
  expect(count).not.toBe(0)
  expect(() => {
    throw new Error("display")
  }).toThrow("display")
  await expect(Promise.resolve(count)).resolves.toBe(1)
})
