/* oxlint-disable unicorn/no-null -- GObject nullable arguments require null. */

import type { Status } from "./protocol.js"
// Minimal CJS boundary for the prototype. No Node imports in the guest.
declare const imports: {
  gi: {
    GLib: {
      getenv: (key: string) => string | null
      setenv: (key: string, value: string, overwrite: boolean) => boolean
      get_home_dir: () => string
      usleep: (micros: number) => void
      file_test: (path: string, flag: number) => boolean
      FileTest: { EXISTS: number }
      Variant: new (type: string, value: unknown) => unknown
    }
    GioUnix: { InputStream: new (options: { fd: number }) => unknown }
    Gio: {
      DataInputStream: new (options: { base_stream: unknown }) => {
        read_line_utf8: (cancel: null) => [string | null, number]
      }
      BusType: { SESSION: number }
      bus_get_sync: (
        type: number,
        cancel: null
      ) => {
        call_sync: (
          name: string,
          path: string,
          iface: string,
          method: string,
          args: unknown,
          result: null,
          flags: number,
          timeout: number,
          cancel: null
        ) => { deep_unpack: () => [boolean, string] }
      }
      SubprocessFlags: { STDOUT_SILENCE: number }
      Subprocess: {
        new: (
          args: readonly string[],
          flags: number
        ) => { force_exit: () => void; wait: (cancel: null) => boolean }
      }
    }
  }
}
declare const print: (message: string) => void
const { Gio, GioUnix, GLib } = imports.gi
const address = GLib.getenv("DBUS_SESSION_BUS_ADDRESS")
const exists = (path: string): boolean =>
  GLib.file_test(path, GLib.FileTest.EXISTS)
if (
  address === null ||
  !address.startsWith("unix:path=/tmp/session/run/") ||
  GLib.get_home_dir() !== "/tmp/session/home" ||
  GLib.getenv("GSETTINGS_BACKEND") !== "keyfile" ||
  exists("/run/user") ||
  exists("/run/dbus/system_bus_socket")
) {
  throw new Error("Missing session isolation")
}
GLib.setenv("DBUS_SYSTEM_BUS_ADDRESS", address, true)
const bus = Gio.bus_get_sync(Gio.BusType.SESSION, null)
const query = (expression: string): unknown => {
  const [ok, json] = bus
    .call_sync(
      "org.Cinnamon",
      "/org/Cinnamon",
      "org.Cinnamon",
      "Eval",
      new GLib.Variant("(s)", [expression]),
      null,
      0,
      3000,
      null
    )
    .deep_unpack()
  if (!ok) {
    throw new Error("Cinnamon query failed")
  }
  return JSON.parse(json) as unknown
}
const shell = Gio.Subprocess.new(
  ["cinnamon", "--wayland", "--nested", "--sm-disable"],
  Gio.SubprocessFlags.STDOUT_SILENCE
)
const ready = (): boolean => {
  try {
    return (
      query("imports.ui.main.runState === imports.ui.main.RunState.RUNNING") ===
      true
    )
  } catch {
    return false
  }
}
try {
  for (let attempt = 0; !ready(); attempt += 1) {
    if (attempt >= 100) {
      throw new Error("Cinnamon startup timed out")
    }
    GLib.usleep(200_000)
  }
  const display = query("imports.gi.GLib.getenv('WAYLAND_DISPLAY')")
  if (
    query("imports.gi.GLib.getenv('DBUS_SYSTEM_BUS_ADDRESS')") !== address ||
    query("imports.gi.GLib.get_home_dir()") !== "/tmp/session/home" ||
    typeof display !== "string" ||
    !/^wayland-\d+$/u.test(display) ||
    !exists(`/tmp/session/run/${display}`)
  ) {
    throw new Error("Unexpected compositor environment")
  }
  const input = new Gio.DataInputStream({
    base_stream: new GioUnix.InputStream({ fd: 0 }),
  })
  print("CINNAMON:ready")
  for (;;) {
    const [command] = input.read_line_utf8(null)
    if (command === null || command === "close") {
      break
    }
    if (command !== "status") {
      throw new Error("Unknown command")
    }
    print(
      `CINNAMON:${JSON.stringify({
        wayland: query("imports.gi.Meta.is_wayland_compositor()") === true,
        privateBus:
          query("imports.gi.GLib.getenv('DBUS_SYSTEM_BUS_ADDRESS')") ===
          address,
        keybindings:
          query("Boolean(imports.ui.main.keybindingManager)") === true,
      } satisfies Status)}`
    )
  }
} finally {
  shell.force_exit()
  shell.wait(null)
}
