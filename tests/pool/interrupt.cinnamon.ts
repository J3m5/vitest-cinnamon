import { test } from "vite-plus/test"

declare const imports: {
  gi: { GLib: { file_set_contents: (file: string, value: string) => boolean } }
}

test("waits for the host to cancel", async () => {
  if (!imports.gi.GLib.file_set_contents("/tmp/session/started", "ready")) {
    throw new Error("Cannot announce the pending test")
  }
  // An empty race never settles, so completion requires host cancellation.
  await Promise.race([])
})
