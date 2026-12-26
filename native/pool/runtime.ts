import { GLOBAL_EXPECT, JestChaiExpect, chai, setState } from "@vitest/expect"
import type { Assertion, ExpectStatic } from "@vitest/expect"

chai.use(JestChaiExpect)
// Vitest attaches matchers to Chai at runtime. Only expose the callable API.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- The plugin augments Chai's assertion prototype.
const installed = chai.expect as ExpectStatic
Object.defineProperty(globalThis, GLOBAL_EXPECT, {
  configurable: true,
  value: installed,
})
setState({ assertionCalls: 0 }, installed)
export const expect: <T>(actual: T) => Assertion<void, T> = installed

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
