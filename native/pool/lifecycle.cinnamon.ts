import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "vite-plus/test"

const events: string[] = []
beforeAll(() => {
  events.push("start")
})
beforeEach(() => {
  events.push("before")
})
afterEach(() => {
  events.push("after")
})
test("first case", () => {
  expect(events).toEqual(["start", "before"])
})
test("second case", () => {
  expect(events).toEqual(["start", "before", "after", "before"])
})
afterAll(() => {
  expect(events).toEqual(["start", "before", "after", "before", "after"])
})
