import { env } from "node:process"
import { cinnamon } from "vitest-cinnamon/config"
import { desktop } from "./acceptance/config.js"

const isolation = env["CINNAMON_ISOLATION"] ?? "file"
if (isolation !== "file" && isolation !== "test") {
  throw new Error("Expected CINNAMON_ISOLATION=file or test")
}
const config: ReturnType<typeof cinnamon> = cinnamon({
  desktop,
  isolation,
  include: ["tests/pool/*.cinnamon.ts", "tests/acceptance/*.cinnamon.ts"],
})
export default config
