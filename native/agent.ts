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
        ) => {
          deep_unpack: () => [boolean, string]
          recursiveUnpack: () => unknown
        }
      }
      SubprocessFlags: { STDOUT_SILENCE: number }
      Subprocess: {
        new: (
          args: readonly string[],
          flags: number
        ) => {
          get_identifier: () => string
          force_exit: () => void
          wait: (cancel: null) => boolean
        }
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
    throw new Error(`Cinnamon query failed: ${json.slice(-1000)}`)
  }
  return JSON.parse(json) as unknown
}
const shell = Gio.Subprocess.new(
  ["cinnamon", "--wayland", "--nested", "--sm-disable"],
  Gio.SubprocessFlags.STDOUT_SILENCE
)
// The guest receives trusted bundles only after confirming shell isolation.
const runSuite = (bundle: string, name: string | null): unknown => {
  const pid = query("new imports.gi.Gio.Credentials().get_unix_pid()")
  if (String(pid) !== shell.get_identifier()) {
    throw new Error("Unexpected shell PID")
  }
  const code = `(()=>{globalThis.__cinnamonResult=null;
 const pid=new imports.gi.Gio.Credentials().get_unix_pid();
 const fail=e=>{globalThis.__cinnamonResult={pid,error:String(e).slice(0,2000),stack:String(e?.stack).slice(0,8000)}};
 try{
${bundle}
 Promise.resolve(CinnamonSuite.execute(${JSON.stringify(name)})).then(value=>{globalThis.__cinnamonResult={pid,value}},fail);
 }catch(e){fail(e)}
 return true})()`
  query(code)
  for (let tick = 0; tick < 1500; tick += 1) {
    const reply = query("globalThis.__cinnamonResult")
    if (reply !== null) {
      if (typeof reply !== "object" || !("pid" in reply) || reply.pid !== pid) {
        throw new Error("Invalid shell response")
      }
      return reply
    }
    GLib.usleep(20_000)
  }
  throw new Error("Suite timeout")
}
type Mode = readonly [string, number, number, number, number, readonly number[]]
type State = readonly [
  number,
  readonly (readonly [readonly [string], readonly Mode[]])[],
  readonly (readonly [number, number, number])[],
]
const layout = (): void => {
  const raw = GLib.getenv("CINNAMON_MONITORS")
  if (raw === null) {
    return
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Validated by settings before spawning the guest.
  const monitors = JSON.parse(raw) as readonly {
    width: number
    height: number
    scale: number
  }[]
  const iface = "org.cinnamon.Muffin.DisplayConfig"
  const call = (method: string, args: unknown): unknown =>
    bus
      .call_sync(
        iface,
        "/org/cinnamon/Muffin/DisplayConfig",
        iface,
        method,
        args,
        null,
        0,
        3000,
        null
      )
      .recursiveUnpack()
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Muffin GetCurrentState D-Bus tuple.
  const state = (): State => call("GetCurrentState", null) as State
  const [serial, physical] = state()
  let x = 0
  const rows = physical.map(([spec, modes], i) => {
    const m = monitors[i]
    if (m === undefined) {
      throw new Error("Unknown output")
    }
    const mode = modes.find(
      (v) =>
        v[1] === m.width &&
        v[2] === m.height &&
        v[5].some((scale) => Math.abs(scale - m.scale) < 0.0001)
    )
    if (mode === undefined) {
      throw new Error("Missing virtual mode")
    }
    const row = [x, 0, m.scale, 0, i === 0, [[spec[0], mode[0], {}]]] as const
    x += Math.round(m.width / m.scale)
    return row
  })
  if (rows.length !== monitors.length) {
    throw new Error("Missing output")
  }
  call(
    "ApplyMonitorsConfig",
    new GLib.Variant("(uua(iiduba(ssa{sv}))a{sv})", [serial, 1, rows, {}])
  )
  for (let tick = 0; tick < 40; tick += 1) {
    const { 2: logical } = state()
    if (
      logical.length === rows.length &&
      rows.every((row) =>
        logical.some((v) => v[0] === row[0] && v[2] === row[2])
      )
    ) {
      return
    }
    GLib.usleep(100_000)
  }
  throw new Error("Incorrect monitor layout")
}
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
  layout()
  const input = new Gio.DataInputStream({
    base_stream: new GioUnix.InputStream({ fd: 0 }),
  })
  print("CINNAMON:ready")
  for (;;) {
    const [command] = input.read_line_utf8(null)
    if (command === null || command === "close") {
      break
    }
    const request: unknown = JSON.parse(command)
    if (
      request === null ||
      typeof request !== "object" ||
      !("version" in request) ||
      request.version !== 1 ||
      !("id" in request) ||
      !Number.isSafeInteger(request.id) ||
      !("op" in request)
    ) {
      throw new Error("Invalid request")
    }
    let result: unknown = false
    if (request.op === "status") {
      result = {
        wayland: query("imports.gi.Meta.is_wayland_compositor()") === true,
        privateBus:
          query("imports.gi.GLib.getenv('DBUS_SYSTEM_BUS_ADDRESS')") ===
          address,
        keybindings:
          query("Boolean(imports.ui.main.keybindingManager)") === true,
      } satisfies Status
    } else if (
      request.op === "suite" &&
      "bundle" in request &&
      typeof request.bundle === "string" &&
      "name" in request &&
      (request.name === null || typeof request.name === "string")
    ) {
      result = runSuite(request.bundle, request.name)
    } else {
      throw new Error("Unknown command")
    }
    print(`CINNAMON:${JSON.stringify({ version: 1, id: request.id, result })}`)
  }
} finally {
  shell.force_exit()
  shell.wait(null)
}
