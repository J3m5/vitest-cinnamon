// Loaded in the disposable CJS shell before Vitest evaluates its modules.
import { AbortController, AbortSignal } from "abort-controller"

import { Event, EventTarget } from "event-target-shim"

declare const imports: { gi: { GLib: { get_monotonic_time: () => number } } }
if (!("EventTarget" in globalThis)) {
  Object.assign(globalThis, { Event, EventTarget })
}
if (!("performance" in globalThis)) {
  Object.assign(globalThis, {
    performance: {
      now: (): number => imports.gi.GLib.get_monotonic_time() / 1000,
    },
  })
}
if (!("AbortController" in globalThis)) {
  Object.assign(globalThis, { AbortController, AbortSignal })
}
