import { beforeEach, describe, expect, test } from "vite-plus/test"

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

describe("nested display", () => {
  let monitors = 0
  beforeEach(() => {
    monitors = global.display.get_n_monitors()
  })
  test("reads the live Muffin display", () => {
    expect.assertions(1)
    expect(monitors).toBe(1)
  })
})
