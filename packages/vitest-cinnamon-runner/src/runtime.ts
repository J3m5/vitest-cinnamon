/// <reference lib="es2024.promise" />
// oxlint-disable-next-line import/no-unassigned-import -- Vitest reads platform globals during module evaluation.
import "./platform.js"
import { TestRunner, expect } from "vite-plus/test"
import type {
  RunnerTestCase,
  RunnerTestFile,
  RunnerTestSuite,
  SerializedConfig,
} from "vite-plus/test"
// Internal Vitest 5 API. Keep this boundary together with the version check in the plugin.
import { startTests } from "vite-plus/test/internal/browser"

interface Descriptor {
  readonly id: string
  readonly name: string
  readonly skipped: boolean
}
type Load = () => Promise<unknown>
type Cleanup = () => unknown
const base: Partial<SerializedConfig> = {
  root: "/",
  setupFiles: [],
  maxConcurrency: 1,
  sequence: { hooks: "stack", setupFiles: "list", seed: 0 },
  testTimeout: 26_000,
  hookTimeout: 5000,
  retry: 0,
  expect: { requireAssertions: false },
  allowOnly: false,
}
const config = {
  ...base,
  experimental: { viteModuleRunner: false, importDurations: { limit: 0 } },
}

const withoutTracing = <T>(
  _name: string,
  attributes: Record<string, unknown> | (() => T),
  operation?: () => T
): T => {
  if (operation !== undefined) {
    return operation()
  }
  if (typeof attributes === "function") {
    return attributes()
  }
  throw new Error("Missing trace operation")
}
const resetAssertions = (task: RunnerTestCase): void => {
  expect.setState({
    currentTestName: task.fullName,
    assertionCalls: 0,
    // oxlint-disable-next-line unicorn/no-null -- Vitest's sentinel for an unset assertion count.
    expectedAssertionsNumber: null,
    isExpectingAssertions: false,
  })
}
// oxlint-disable-next-line typescript/promise-function-async -- Suite hooks return an already resolved promise without snapshot RPC.
const skipSnapshots = (): Promise<void> => Promise.resolve()

// There is no filesystem snapshot service or Node module runner in this process.
class CinnamonRunner extends TestRunner {
  public override readonly importFile: Load
  public constructor(load: Load) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Only the in-shell subset of the worker config exists in CJS.
    super(config as unknown as SerializedConfig)
    this.importFile = load
  }
  public onCollected?: (files: RunnerTestFile[]) => Promise<void>
  public override trace = withoutTracing
  public override onBeforeRunSuite = skipSnapshots
  public override onAfterRunSuite = skipSnapshots
  public override onBeforeTryTask = resetAssertions
}

const cases = (suite: RunnerTestSuite): RunnerTestCase[] =>
  suite.tasks.flatMap((task) => (task.type === "suite" ? cases(task) : [task]))
const select = (suite: RunnerTestSuite, ids: ReadonlySet<string>): boolean => {
  let active = false
  for (const task of suite.tasks) {
    if (task.mode === "skip" || task.mode === "todo") {
      continue
    }
    if (task.type === "suite" ? select(task, ids) : ids.has(task.id)) {
      active = true
    } else {
      task.mode = "skip"
    }
  }
  return active
}
const checkSuite = (suite: RunnerTestSuite): void => {
  const failure = suite.result?.errors?.[0]
  if (failure !== undefined) {
    const error = new Error(failure.message)
    if (failure.stack !== undefined) {
      error.stack = failure.stack
    }
    throw error
  }
  for (const task of suite.tasks) {
    if (task.type === "suite") {
      checkSuite(task)
    }
  }
}
const describeTask = (task: RunnerTestCase): Descriptor => ({
  id: task.id,
  name: task.fullTestName,
  skipped: task.mode === "skip" || task.mode === "todo",
})

type Results = {
  id: string
  state: string | undefined
  error: string | undefined
  stack: string | undefined
}[]
const results = (file: RunnerTestFile): Results => {
  checkSuite(file)
  return cases(file).map((task) => {
    const failure = task.result?.errors?.[0]
    return {
      id: task.id,
      state: task.result?.state,
      error: failure?.message,
      stack: failure?.stack,
    }
  })
}

// Pause after Vitest collection. The host can now apply CLI filters before any hooks run.
// oxlint-disable-next-line typescript/promise-function-async -- Return the live runner promise across the collection boundary.
export const run = (
  id: string | null,
  filepath: string,
  load: Load
): Promise<Results | Descriptor[]> => {
  const specs = [{ filepath, testIds: id === null ? undefined : [id] }]
  const cleanups: Cleanup[] = []
  const state = {
    ctx: { pool: "cinnamon", config, files: specs, providedContext: {} },
    config,
    filepath,
    environment: { name: "cinnamon", viteEnvironment: "client" },
    durations: { fetch: 0 },
    onCleanup: (fn: Cleanup): void => {
      cleanups.push(fn)
    },
  }
  Object.defineProperty(globalThis, "__vitest_worker__", {
    configurable: true,
    value: state,
  })
  const runner = new CinnamonRunner(load)
  const catalog = Promise.withResolvers<Descriptor[]>()
  const selection = Promise.withResolvers<string[]>()
  if (id === null) {
    runner.onCollected = async ([file]): Promise<void> => {
      if (file === undefined) {
        throw new Error("Missing Vitest file")
      }
      checkSuite(file)
      catalog.resolve(cases(file).map((task) => describeTask(task)))
      select(file, new Set(await selection.promise))
    }
  }
  const execute = async (): Promise<Results> => {
    try {
      const [file] = await startTests(specs, runner)
      if (file === undefined) {
        throw new Error("Missing Vitest file")
      }
      return results(file)
    } finally {
      await Promise.all(cleanups.map((fn) => fn()))
    }
  }
  const finished = execute()
  if (id !== null) {
    return finished
  }
  Object.assign(globalThis, {
    cinnamonSelection: {
      // oxlint-disable-next-line typescript/promise-function-async -- Resume the already running suite.
      execute: (encoded: string): Promise<Results> => {
        const ids: unknown = JSON.parse(encoded)
        if (
          !Array.isArray(ids) ||
          !ids.every((key: unknown) => typeof key === "string")
        ) {
          throw new Error("Invalid selection")
        }
        selection.resolve(ids)
        return finished
      },
    },
  })
  return Promise.race([catalog.promise, finished])
}
