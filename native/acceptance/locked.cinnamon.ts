import { expect, test } from "../pool/runtime.js"
import { pause, toggle, until } from "./shell.js"

interface Binding {
  readonly bindings?: readonly string[]
  readonly name: string
  readonly allowedModes: number
}
interface Service {
  readonly export: (bus: unknown, path: string) => void
  readonly unexport: () => void
}
declare const imports: {
  gi: {
    Gio: {
      DBus: { session: unknown }
      DBusExportedObject: {
        wrapJSObject: (xml: string, impl: object) => Service
      }
      bus_own_name_on_connection: (
        bus: unknown,
        name: string,
        flags: number,
        acquired: () => void,
        lost: () => void
      ) => number
      bus_unown_name: (id: number) => void
      Settings: new (options: { schema_id: string }) => {
        set_string: (key: string, value: string) => boolean
      }
    }
    GLib: { get_monotonic_time: () => number; getenv: (name: string) => string }
    Clutter: {
      get_default_backend: () => {
        get_default_seat: () => {
          create_virtual_device: (type: number) => {
            notify_keyval: (time: number, key: number, state: number) => void
          }
        }
      }
      InputDeviceType: { KEYBOARD_DEVICE: number }
      KEY_PowerOff: number
      KeyState: { PRESSED: number; RELEASED: number }
    }
    CDesktopEnums: { MediaKeyType: { SHUTDOWN: number } }
    Cinnamon: { ActionMode: { LOCK_SCREEN: number; UNLOCK_SCREEN: number } }
  }
  ui: {
    main: {
      actionMode: number
      screensaverController: {
        lockScreen: (animate: boolean) => void
        locked: boolean
      }
      keybindingManager: {
        bindings: Map<string, Binding>
        _lookupEntry: (name: string) => readonly [unknown, Binding | undefined]
      }
      _shouldFilterKeybinding: (b: Binding) => boolean
    }
  }
}
const uuid = "locked-power-suspend@local"
const { Gio, GLib, Clutter, Cinnamon, CDesktopEnums } = imports.gi
const { main } = imports.ui
const manager = main.keybindingManager
const bindings = (): string =>
  JSON.stringify(
    [...manager.bindings.values()]
      .filter((b) =>
        (b.bindings ?? []).some(
          (key) => key === "XF86PowerOff" || key === "<Control><Alt>End"
        )
      )
      .map((b) => [b.name, b.bindings, b.allowedModes])
  )
const checkModes = (): void => {
  const [, own] = manager._lookupEntry(uuid)
  const [, other] = manager._lookupEntry(
    `media-keys-${CDesktopEnums.MediaKeyType.SHUTDOWN}`
  )
  if (own === undefined || other === undefined) {
    throw new Error("Missing power bindings")
  }
  expect(main._shouldFilterKeybinding(own)).toBe(false)
  expect(main._shouldFilterKeybinding(other)).toBe(true)
}
const exercise = async (calls: readonly boolean[]): Promise<void> => {
  const seat = Clutter.get_default_backend().get_default_seat()
  const keyboard = seat.create_virtual_device(
    Clutter.InputDeviceType.KEYBOARD_DEVICE
  )
  const press = async (): Promise<void> => {
    for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED]) {
      keyboard.notify_keyval(
        GLib.get_monotonic_time(),
        Clutter.KEY_PowerOff,
        state
      )
    }
    await pause(350)
  }
  const power = new Gio.Settings({
    schema_id: "org.cinnamon.settings-daemon.plugins.power",
  })
  expect(power.set_string("button-power", "suspend")).toBe(true)
  await pause(1000)
  const baseline = bindings()
  await toggle(uuid, true)
  expect(bindings()).toBe(baseline)
  main.screensaverController.lockScreen(false)
  await until(
    () =>
      main.screensaverController.locked &&
      main.actionMode === Cinnamon.ActionMode.LOCK_SCREEN,
    "Lock failed"
  )
  await pause(1500)
  checkModes()
  await press()
  expect(JSON.stringify(calls)).toBe("[false]")
  await pause(1500)
  await toggle(uuid, false)
  expect(bindings()).toBe(baseline)
  await press()
  expect(calls.length).toBe(1)
  await toggle(uuid, true)
  main.actionMode = Cinnamon.ActionMode.UNLOCK_SCREEN
  checkModes()
  await press()
  await press()
  expect(JSON.stringify(calls)).toBe("[false,false]")
  await pause(1500)
  expect(power.set_string("button-power", "shutdown")).toBe(true)
  await pause(150)
  await press()
  expect(calls.length).toBe(2)
  expect(main.screensaverController.locked).toBe(true)
  await toggle(uuid, false)
  expect(bindings()).toBe(baseline)
}
test("routes power only to private logind while locked and allowed", async () => {
  const address = GLib.getenv("DBUS_SESSION_BUS_ADDRESS")
  expect(address.startsWith("unix:path=/tmp/session/run/")).toBe(true)
  expect(GLib.getenv("DBUS_SYSTEM_BUS_ADDRESS")).toBe(address)
  const calls: boolean[] = []
  const mock = Gio.DBusExportedObject.wrapJSObject(
    '<node><interface name="org.freedesktop.login1.Manager"><method name="Suspend"><arg type="b" direction="in"/></method></interface></node>',
    {
      Suspend: (interactive: boolean): void => {
        calls.push(interactive)
      },
    }
  )
  mock.export(Gio.DBus.session, "/org/freedesktop/login1")
  let owned = false
  const owner = Gio.bus_own_name_on_connection(
    Gio.DBus.session,
    "org.freedesktop.login1",
    0,
    () => {
      owned = true
    },
    () => {
      owned = false
    }
  )
  try {
    await until(() => owned, "Missing private logind")
    await exercise(calls)
  } finally {
    Gio.bus_unown_name(owner)
    mock.unexport()
  }
})
