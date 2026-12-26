import { expect } from "../pool/runtime.js"

declare const imports: {
  gi: {
    GLib: {
      timeout_add: (
        priority: number,
        delay: number,
        callback: () => boolean
      ) => number
    }
  }
  ui: { extensionSystem: { runningExtensions: readonly string[] } }
}
declare const global: {
  settings: {
    get_strv: (key: string) => string[]
    set_strv: (key: string, values: readonly string[]) => boolean
  }
}

// Yield to Muffin between actions, including when a test fails.
// oxlint-disable-next-line typescript/promise-function-async -- Adapt a GLib timer.
export const pause = (ms: number): Promise<void> =>
  // oxlint-disable-next-line promise/avoid-new -- GLib timers provide callbacks.
  new Promise<void>((resolve) => {
    imports.gi.GLib.timeout_add(0, ms, () => {
      resolve()
      return false
    })
  })
export const until = async (
  check: () => boolean,
  message: string
): Promise<void> => {
  for (let tick = 0; tick < 60; tick += 1) {
    if (check()) {
      return
    }
    // oxlint-disable-next-line no-await-in-loop -- Poll after the next compositor event.
    await pause(80)
  }
  throw new Error(message)
}
export const toggle = async (uuid: string, on: boolean): Promise<void> => {
  const key = "enabled-extensions"
  const list = global.settings
    .get_strv(key)
    .filter((item) => item !== uuid && item !== `!${uuid}`)
  if (on) {
    list.push(uuid)
  }
  expect(global.settings.set_strv(key, list)).toBe(true)
  await until(
    () => imports.ui.extensionSystem.runningExtensions.includes(uuid) === on,
    `Cannot toggle ${uuid} to ${String(on)}`
  )
  await pause(180)
}
