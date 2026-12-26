import { expect, test, vi } from "vite-plus/test"
import { cinnamon } from "../packages/vitest-cinnamon/src/config.js"

vi.mock("vite-plus/test/node", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  version: "5.2.0",
}))

test("rejects an unqualified Vitest version before creating a desktop", () => {
  expect((): ReturnType<typeof cinnamon> => cinnamon()).toThrow(
    "requires Vitest 5.1.2, received 5.2.0"
  )
})
