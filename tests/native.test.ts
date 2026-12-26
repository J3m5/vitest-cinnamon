import { env } from "node:process"
import { test as base, expect } from "vite-plus/test"
import { cinnamonFixture, withCinnamon } from "vitest-cinnamon/nested"
import type { Cinnamon } from "vitest-cinnamon/nested"

const test = base.extend<{ readonly cinnamon: Cinnamon }>({
  cinnamon: cinnamonFixture,
})

test.skipIf(env["CINNAMON_NATIVE"] !== "1")(
  "queries the same private Cinnamon session twice",
  async ({ cinnamon }: { readonly cinnamon: Cinnamon }) => {
    const status = await cinnamon.status()
    expect(status).toEqual({
      wayland: true,
      privateBus: true,
      keybindings: true,
    })
    expect(await cinnamon.status()).toEqual(status)
  },
  65_000
)

test.skipIf(env["CINNAMON_NATIVE"] !== "1")(
  "tears down a session when a scenario fails",
  async () => {
    await expect(
      withCinnamon(async (session) => {
        await session.status()
        throw new Error("scenario interrupted")
      })
    ).rejects.toThrow("scenario interrupted")
  },
  65_000
)

test.skipIf(env["CINNAMON_NATIVE"] !== "1")(
  "interrupts an uncompleted guest command on cancellation",
  async () => {
    const controller = new AbortController()
    await expect(
      withCinnamon(async (session) => {
        const pending = session.execute(
          "const CinnamonSuite={execute:()=>new Promise(()=>{})}",
          "pending"
        )
        setTimeout(() => {
          controller.abort()
        }, 100)
        await pending
      }, controller.signal)
    ).rejects.toThrow("Agent exited")
  },
  65_000
)
