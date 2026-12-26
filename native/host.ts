import { parseStatus } from "./protocol.js"
import type { Status } from "./protocol.js"
import type { ChildProcessWithoutNullStreams } from "node:child_process"
import { spawn } from "node:child_process"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { createInterface } from "node:readline"

const root = "/tmp/session"
const config = `<busconfig><apparmor mode="disabled"/><type>session</type>
<listen>unix:tmpdir=${root}/run</listen>
<policy context="default"><allow send_destination="*"/><allow receive_sender="*"/>
<allow own="*"/></policy></busconfig>`

const launch = (work: string): ChildProcessWithoutNullStreams =>
  spawn(
    "bwrap",
    [
      "--die-with-parent",
      "--unshare-pid",
      "--unshare-net",
      "--ro-bind",
      "/usr",
      "/usr",
      "--ro-bind",
      "/etc",
      "/etc",
      "--symlink",
      "usr/bin",
      "/bin",
      "--symlink",
      "usr/lib",
      "/lib",
      "--symlink",
      "usr/lib64",
      "/lib64",
      "--proc",
      "/proc",
      "--dev",
      "/dev",
      "--tmpfs",
      "/run",
      "--tmpfs",
      "/tmp",
      "--bind",
      work,
      root,
      "--ro-bind",
      path.resolve("dist/native/agent.js"),
      "/project/agent.js",
      "--chdir",
      "/project",
      "xvfb-run",
      "-e",
      "/dev/stderr",
      "-a",
      "-s",
      "-screen 0 1600x1000x24 -nolisten tcp",
      "dbus-run-session",
      `--config-file=${root}/bus.conf`,
      "--",
      "cjs",
      "-m",
      "/project/agent.js",
    ],
    {
      env: {
        HOME: `${root}/home`,
        XDG_RUNTIME_DIR: `${root}/run`,
        TMPDIR: `${root}/tmp`,
        PATH: "/usr/bin:/bin",
        XDG_CURRENT_DESKTOP: "X-Cinnamon",
        XDG_SESSION_TYPE: "wayland",
        GSETTINGS_BACKEND: "keyfile",
        GIO_USE_VFS: "local",
        NO_AT_BRIDGE: "1",
        LANG: "C.UTF-8",
        LIBGL_ALWAYS_SOFTWARE: "1",
        DBUS_SYSTEM_BUS_ADDRESS: "unix:path=/run/no-system-bus",
        __EGL_VENDOR_LIBRARY_FILENAMES:
          "/usr/share/glvnd/egl_vendor.d/50_mesa.json",
        __GLX_VENDOR_LIBRARY_NAME: "mesa",
      },
      timeout: 50_000,
      killSignal: "SIGKILL",
    }
  )

export interface Cinnamon {
  readonly status: () => Promise<Status>
}
const connect = (
  work: string
): {
  child: ReturnType<typeof launch>
  done: Promise<number | null>
  read: () => Promise<string>
  stop: () => Promise<void>
  logs: () => string
} => {
  const child = launch(work)
  let logs = ""
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    logs = (logs + chunk).slice(-3000)
  })
  child.on("error", (error: Readonly<Error>) => {
    logs += error.message
  })
  child.stdin.on("error", (error: Readonly<Error>) => {
    logs += error.message
  })
  // oxlint-disable-next-line promise/avoid-new -- Adapt the process close event.
  const done = new Promise<number | null>((resolve) => {
    child.once("close", resolve)
  })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const read = async (): Promise<string> => {
    for (;;) {
      // oxlint-disable-next-line no-await-in-loop -- Consume frames in wire order.
      const line = await lines.next()
      if (line.done === true) {
        throw new Error(`Agent exited: ${logs}`)
      }
      if (line.value.startsWith("CINNAMON:")) {
        return line.value.slice("CINNAMON:".length)
      }
    }
  }
  const stop = async (): Promise<void> => {
    child.stdin.end("close\n")
    const timer = setTimeout(() => {
      child.kill("SIGKILL")
    }, 4000)
    await done
    clearTimeout(timer)
  }
  return { child, done, read, logs: () => logs, stop }
}
const run = async (
  work: string,
  use: (session: Cinnamon) => Promise<void>
): Promise<void> => {
  const { child, done, read, logs, stop } = connect(work)
  try {
    if ((await read()) !== "ready") {
      throw new Error("Unexpected agent handshake")
    }
    await use({
      status: async () => {
        child.stdin.write("status\n")
        return parseStatus(JSON.parse(await read()))
      },
    })
  } finally {
    await stop()
  }
  if ((await done) !== 0) {
    throw new Error(`Session failed: ${logs()}`)
  }
}
export const withCinnamon = async (
  use: (session: Cinnamon) => Promise<void>
): Promise<void> => {
  const work = await mkdtemp(path.join(tmpdir(), "vitest-cinnamon-native-"))
  try {
    await Promise.all(
      ["home", "run", "tmp"].map(async (name) => {
        await mkdir(path.join(work, name), { mode: 0o700 })
      })
    )
    await writeFile(path.join(work, "bus.conf"), config)
    await run(work, use)
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

// Vitest discovers dependencies by parsing the destructured argument.
export const cinnamonFixture = async (
  // oxlint-disable-next-line no-empty-pattern -- This fixture has no dependencies.
  {}: object,
  use: (session: Cinnamon) => Promise<void>
): Promise<void> => {
  await withCinnamon(use)
}
