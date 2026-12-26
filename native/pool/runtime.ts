// Bundled by Vite and evaluated in the private Cinnamon shell only.
type Body = () => void | Promise<void>
const tests: {
  readonly name: string
  readonly body: Body
  readonly skipped: boolean
}[] = []
const register = (name: string, body: Body, skipped = false): void => {
  if (name.length === 0 || tests.some((entry) => entry.name === name)) {
    throw new Error("Missing or duplicate test name")
  }
  tests.push({ name, body, skipped })
}
type Register = (name: string, body: Body) => void
export const test: Register & { readonly skip: Register } = Object.assign(
  (name: string, body: Body): void => {
    register(name, body)
  },
  {
    skip: (name: string, body: Body): void => {
      register(name, body, true)
    },
  }
)
export const expect = (
  actual: unknown
): {
  readonly toBe: (expected: unknown) => void
  readonly toBeGreaterThan: (expected: number) => void
} => ({
  toBe(expected: unknown): void {
    if (!Object.is(actual, expected)) {
      throw new Error(
        `Expected ${String(expected)}, received ${String(actual)}`
      )
    }
  },
  toBeGreaterThan(expected: number): void {
    if (typeof actual !== "number" || !(actual > expected)) {
      throw new Error(`Expected > ${expected}, received ${String(actual)}`)
    }
  },
})
export const execute = async (
  name: string | null
): Promise<true | { name: string; skipped: boolean }[]> => {
  if (name === null) {
    return tests.map(({ name: label, skipped }) => ({ name: label, skipped }))
  }
  const selected = tests.find((entry) => entry.name === name)
  if (selected === undefined || selected.skipped) {
    throw new Error("Test not runnable")
  }
  await selected.body()
  return true
}
