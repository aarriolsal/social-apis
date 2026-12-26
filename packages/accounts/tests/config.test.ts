import { afterEach, expect, test } from 'bun:test'
import { accountsConfig } from '../src/config'

const saved = { ...process.env }
const restore = (names: string[]) => {
  for (const name of names) {
    if (saved[name] === undefined) delete process.env[name]
    else process.env[name] = saved[name]
  }
}
afterEach(() => restore(['DATA_DIR', 'XDG_DATA_HOME']))

test('where the sessions go, read when asked', () => {
  process.env.DATA_DIR = '/data'
  delete process.env.XDG_DATA_HOME
  expect(accountsConfig()).toEqual({ dataDir: '/data', xdgDataHome: undefined })
})
