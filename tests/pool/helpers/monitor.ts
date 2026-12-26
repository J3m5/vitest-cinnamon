import { expect } from "vite-plus/test"

export const checkMonitor = (count: number): void => {
  expect(count).toBe(-2)
}
