import type { CinnamonOptions } from "./options.js"
import { fixtures, install, settings } from "./install.js"
import { parseStatus } from "./protocol.js"
import type { Status } from "./protocol.js"
import type { ChildProcessWithoutNullStreams } from "node:child_process"
import { spawn } from "node:child_process"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { createInterface } from "node:readline"

export type { CinnamonOptions, Monitor } from "./options.js"

const root = "/tmp/session"
const config = `<busconfig><apparmor mode="disabled"/><type>session</type>
<listen>unix:tmpdir=${root}/run</listen>
<policy context="default"><allow send_destination="*"/><allow receive_sender="*"/>
<allow own="*"/></policy></busconfig>`

const launch = (
  work: string,
  options: CinnamonOptions
): ChildProcessWithoutNullStreams =>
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
      fileURLToPath(new URL("agent.js", import.meta.url)),
      "/project/agent.js",
      ...Object.entries(options.files ?? {}).flatMap(
        ([name, file]: readonly [string, string]) => [
          "--ro-bind",
          file,
          `/project/${name}`,
        ]
      ),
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
        ...settings(options),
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
  readonly execute: (bundle: string, name: string | null) => Promise<unknown>
  readonly status: () => Promise<Status>
}
const connect = (
  work: string,
  options: CinnamonOptions
): {
  child: ReturnType<typeof launch>
  done: Promise<number | null>
  read: () => Promise<string>
  exited: () => Promise<never>
  stop: () => Promise<void>
  logs: () => string
} => {
  const child = launch(work, options)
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
  const exited = async (): Promise<never> => {
    await done
    throw new Error(`Agent exited: ${logs}`)
  }
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const read = async (): Promise<string> => {
    for (;;) {
      // oxlint-disable-next-line no-await-in-loop -- Consume frames in wire order.
      const line = await lines.next()
      if (line.done === true) {
        return exited()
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
  return { child, done, read, exited, logs: () => logs, stop }
}
const run = async (
  work: string,
  options: CinnamonOptions,
  use: (session: Cinnamon) => Promise<void>,
  signal?: Readonly<AbortSignal>
): Promise<void> => {
  signal?.throwIfAborted()
  const { child, done, read, exited, logs, stop } = connect(work, options)
  const abort = (): void => {
    child.kill("SIGKILL")
  }
  signal?.addEventListener("abort", abort, { once: true })
  let id = 0
  let pending = false
  const request = async (payload: object): Promise<unknown> => {
    signal?.throwIfAborted()
    if (pending) {
      throw new Error("Concurrent session call")
    }
    pending = true
    try {
      id += 1
      child.stdin.write(`${JSON.stringify({ version: 1, id, ...payload })}\n`)
      const reply: unknown = JSON.parse(await read())
      if (
        typeof reply !== "object" ||
        reply === null ||
        !("version" in reply) ||
        reply.version !== 1 ||
        !("id" in reply) ||
        reply.id !== id ||
        !("result" in reply)
      ) {
        throw new Error("Unexpected agent response")
      }
      return reply.result
    } finally {
      pending = false
    }
  }
  try {
    if ((await read()) !== "ready") {
      throw new Error("Unexpected agent handshake")
    }
    signal?.throwIfAborted()
    const active = use({
      status: async () => parseStatus(await request({ op: "status" })),
      execute: async (bundle, name) => {
        const response = await request({ op: "suite", bundle, name })
        return response
      },
    })
    // A caller can be waiting on its own work when the desktop goes away.
    await Promise.race([active, exited()])
  } catch (error) {
    signal?.throwIfAborted()
    throw error
  } finally {
    signal?.removeEventListener("abort", abort)
    await stop()
  }
  signal?.throwIfAborted()
  if ((await done) !== 0) {
    throw new Error(`Session failed: ${logs()}`)
  }
}
export interface CinnamonProvider {
  readonly session: (
    use: (session: Cinnamon) => Promise<void>,
    signal?: Readonly<AbortSignal>
  ) => Promise<void>
}
const sessionFor =
  (options: CinnamonOptions): CinnamonProvider["session"] =>
  async (
    use: (session: Cinnamon) => Promise<void>,
    signal?: Readonly<AbortSignal>
  ): Promise<void> => {
    signal?.throwIfAborted()
    const work = await mkdtemp(path.join(tmpdir(), "vitest-cinnamon-native-"))
    try {
      await Promise.all(
        ["home", "run", "tmp"].map(async (name) => {
          await mkdir(path.join(work, name), { mode: 0o700 })
        })
      )
      await writeFile(path.join(work, "bus.conf"), config)
      if (options.archive !== undefined) {
        await install(work, options.archive)
      }
      await run(
        work,
        { ...options, files: await fixtures(options) },
        use,
        signal
      )
    } finally {
      await rm(work, { recursive: true, force: true })
    }
  }

export const nested = (options: CinnamonOptions = {}): CinnamonProvider => ({
  session: sessionFor(options),
})
export const withCinnamon: CinnamonProvider["session"] = nested().session

// Vitest discovers dependencies by parsing the destructured argument.
export const cinnamonFixture = async (
  // oxlint-disable-next-line no-empty-pattern -- This fixture has no dependencies.
  {}: object,
  use: (session: Cinnamon) => Promise<void>
): Promise<void> => {
  await nested().session(use)
}
