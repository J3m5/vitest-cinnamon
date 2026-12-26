import { env } from "node:process"
import path from "node:path"
import type { CinnamonOptions } from "../../src/session.js"

export const desktop = (file: string): CinnamonOptions => {
  const name = path.basename(file)
  if (
    ![
      "locked.cinnamon.ts",
      "windows.cinnamon.ts",
      "mixed.cinnamon.ts",
    ].includes(name)
  ) {
    return {}
  }
  const locked = name === "locked.cinnamon.ts"
  const archive = env[locked ? "LOCKED_POWER_ZIP" : "WINDOW_MEMORY_ZIP"]
  if (archive === undefined) {
    throw new Error(
      "Set LOCKED_POWER_ZIP and WINDOW_MEMORY_ZIP to the verified release archives"
    )
  }
  const uuid = locked ? "locked-power-suspend@local" : "window-memory@j3m5"
  const assets = [`locale/fr/LC_MESSAGES/${uuid}.mo`]
  if (!locked) {
    assets.push("settings-schema.json")
  }
  return {
    archive: { uuid, assets, path: archive },
    ...(name === "mixed.cinnamon.ts"
      ? {
          monitors: [
            { width: 2560, height: 1600, scale: 1.25 },
            { width: 3840, height: 2160, scale: 1 },
          ],
        }
      : {}),
  }
}
