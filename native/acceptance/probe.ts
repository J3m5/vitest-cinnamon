import { pause, toggle, until } from "./shell.js"
import { expect } from "../pool/runtime.js"

interface Rect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}
interface Window {
  readonly get_title: () => string
  readonly get_pid: () => number
  readonly get_monitor: () => number
  readonly get_client_type: () => number
  readonly get_work_area_for_monitor: (index: number) => Rect
  readonly get_frame_rect: () => Rect
  readonly move_to_monitor: (index: number) => void
  readonly move_frame: (user: boolean, x: number, y: number) => void
  readonly tile_mode: number
}
declare const global: {
  get_window_actors: () => readonly {
    readonly get_meta_window: () => Window | null
  }[]
  display: { push_tile: (win: Window, direction: number) => void }
}
declare const imports: {
  gi: {
    Meta: { MotionDirection: { LEFT: number; RIGHT: number; DOWN: number } }
    Gio: {
      SubprocessLauncher: new (options: { flags: number }) => {
        setenv: (name: string, value: string, overwrite: boolean) => void
        spawnv: (args: readonly string[]) => {
          get_identifier: () => string
          force_exit: () => void
          wait: (cancel: null) => boolean
        }
      }
    }
  }
}
const script = `imports.gi.versions.Gtk="3.0"
const {Gtk,GLib}=imports.gi
GLib.set_prgname("j3m5-window-memory-"+GLib.getenv("GDK_BACKEND"))
Gtk.init(null)
const win=new Gtk.Window({title:"Window Memory test"})
win.set_default_size(360,220)
win.set_accept_focus(false)
win.show_all()
GLib.timeout_add_seconds(0,8,()=>{Gtk.main_quit();return false})
Gtk.main()`
const uuid = "window-memory@j3m5"
export const enable = async (on: boolean): Promise<void> => {
  await toggle(uuid, on)
}
const sample = async (
  backend: string,
  use: (win: Window) => Promise<void>
): Promise<void> => {
  const launcher = new imports.gi.Gio.SubprocessLauncher({ flags: 0 })
  launcher.setenv("GDK_BACKEND", backend, true)
  const probe = launcher.spawnv(["cjs", "-c", script])
  try {
    const pid = Number(probe.get_identifier())
    const find = (): Window | undefined =>
      global
        .get_window_actors()
        .map((actor) => actor.get_meta_window())
        .find(
          (win): win is Window =>
            win?.get_pid() === pid && win.get_title() === "Window Memory test"
        )
    await until(() => find() !== undefined, `Missing ${backend} GTK window`)
    const win = find()
    if (win === undefined) {
      throw new Error("GTK window disappeared")
    }
    await use(win)
  } finally {
    probe.force_exit()
    // oxlint-disable-next-line unicorn/no-null -- No Gio.Cancellable.
    probe.wait(null)
    await pause(300)
  }
}
const frame = (win: Window): string => {
  const rect = win.get_frame_rect()
  const area = win.get_work_area_for_monitor(win.get_monitor())
  return JSON.stringify([
    rect.x - area.x,
    rect.y - area.y,
    rect.width,
    rect.height,
    win.get_monitor(),
    win.tile_mode,
    win.get_client_type(),
  ])
}
export const roundTrip = async (
  backend: string,
  target: number,
  tiled: boolean,
  mixed: boolean
): Promise<number> => {
  let before = ""
  let client = -1
  const x = mixed ? 192 : 128
  const y = mixed ? 160 : 112
  const mode = backend === "wayland" ? 4 : 6
  await sample(backend, async (win) => {
    await pause(850)
    const area = win.get_work_area_for_monitor(target)
    if (tiled) {
      expect(win.tile_mode).toBe(0)
      const directions = imports.gi.Meta.MotionDirection
      global.display.push_tile(
        win,
        backend === "wayland" ? directions.LEFT : directions.RIGHT
      )
      global.display.push_tile(win, directions.DOWN)
    } else {
      if (mixed) {
        win.move_to_monitor(target)
      }
      win.move_frame(true, area.x + x, area.y + y)
    }
    await pause(500)
    expect(win.get_monitor()).toBe(target)
    if (tiled) {
      expect(win.tile_mode).toBe(mode)
    } else {
      expect(win.get_frame_rect().x - area.x).toBe(x)
      expect(win.get_frame_rect().y - area.y).toBe(y)
    }
    client = win.get_client_type()
    before = frame(win)
  })
  await enable(false)
  await enable(true)
  await sample(backend, async (win) => {
    await until(
      () => frame(win) === before,
      `Failed ${backend} restoration of ${before}, initial frame ${frame(win)}`
    )
    expect(frame(win)).toBe(before)
  })
  return client
}
