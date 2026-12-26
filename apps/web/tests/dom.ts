// A browser's DOM for the components' tests (happy-dom), only while a file's tests run: the
// server's tests share the process and must not see it. What needs it (the components, i18n,
// which reads the page's language) is imported after it is in place:
//
//   const load = withDom(() => import('../../src/components/Dialog'))
//   test('…', () => { const { Dialog } = load(); … })
//
// Each file has a page of its own, so Testing Library's `screen` (tied to the page that was
// there when it was first imported) would look at another file's: query with
// `within(document.body)` instead, and `cleanup()` at the end of each test.

import { afterAll, beforeAll } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'

// Testing Library would add its own afterEach when imported, here inside beforeAll: each test
// cleans up after itself instead.
process.env.RTL_SKIP_AUTO_CLEANUP = 'true'

// Bun's own timers stay: React keeps the ones it finds when it first loads, and happy-dom's
// stop when its page closes after a file's tests, so the next file's effects would never run.
const TIMERS = [
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'setImmediate',
  'clearImmediate',
  'queueMicrotask',
  'MessageChannel',
] as const

export const withDom = <T>(importer: () => Promise<T>) => {
  let loaded: T | null = null
  beforeAll(async () => {
    const own = TIMERS.map((name) => [name, Reflect.get(globalThis, name)] as const)
    GlobalRegistrator.register({ url: 'http://localhost:3010/', width: 1280, height: 900 })
    for (const [name, value] of own) Reflect.set(globalThis, name, value)
    loaded = await importer()
  })
  afterAll(async () => {
    // What React still had scheduled (an answer that came after the last test, its re-render)
    // runs on those timers: let it finish while there's still a page, not after.
    await new Promise((resolve) => setTimeout(resolve, 50))
    await GlobalRegistrator.unregister()
  })
  return () => {
    if (!loaded) throw new Error('withDom: used before its beforeAll ran')
    return loaded
  }
}
