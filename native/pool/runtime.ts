// oxlint-disable-next-line import/no-unassigned-import -- Vitest reads platform globals during module evaluation.
import "./platform.js"
import { TestRunner, expect } from "vite-plus/test"
import type {
  RunnerTask,
  RunnerTestCase,
  RunnerTestSuite,
  SerializedConfig,
} from "vite-plus/test"
// Internal Vitest 5 API. Keep this boundary together with the version check in the plugin.
import { collectTests, startTests } from "vite-plus/test/internal/browser"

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
  public override trace = withoutTracing
  public override onBeforeRunSuite = skipSnapshots
  public override onAfterRunSuite = skipSnapshots
  public override onBeforeTryTask = resetAssertions
}

const cases = (suite: RunnerTestSuite): RunnerTestCase[] =>
  suite.tasks.flatMap((task) => (task.type === "suite" ? cases(task) : [task]))
const check = (task: RunnerTask): void => {
  const failure = task.result?.errors?.[0]
  if (failure !== undefined) {
    const error = new Error(failure.message)
    if (failure.stack !== undefined) {
      error.stack = failure.stack
    }
    throw error
  }
  if (task.type === "suite") {
    for (const child of task.tasks) {
      check(child)
    }
  }
  if (task.result?.state === "fail") {
    throw new Error(`Failed native task: ${task.name}`)
  }
}
const describeTask = (task: RunnerTestCase): Descriptor => ({
  id: task.id,
  name: task.fullTestName,
  skipped: task.mode === "skip" || task.mode === "todo",
})

export const run = async (
  id: string | null,
  filepath: string,
  load: Load
): Promise<true | Descriptor[]> => {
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
  try {
    const runner = new CinnamonRunner(load)
    const [file] = await (id === null ? collectTests : startTests)(
      specs,
      runner
    )
    if (file === undefined) {
      throw new Error("Missing Vitest file")
    }
    check(file)
    const tasks = cases(file)
    if (id === null) {
      return tasks.map((task) => describeTask(task))
    }
    const passed = tasks.filter((task) => task.result?.state === "pass")
    if (passed.length !== 1 || passed[0]?.id !== id) {
      throw new Error("Selected test did not pass")
    }
    return true
  } finally {
    await Promise.all(cleanups.map((fn) => fn()))
  }
}
