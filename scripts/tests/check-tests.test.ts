import { expect, test } from 'bun:test'
import { compare, isCode, runs, testsOf, untested } from '../check-tests'

test('the tests a file may have, at the same path under tests/', () => {
  expect(testsOf('apps/api/src/mediaArchive.ts')).toEqual([
    'apps/api/tests/mediaArchive.test.ts',
    'apps/api/tests/mediaArchive.test.tsx',
    'apps/api/tests/mediaArchive.integration.test.ts',
  ])
  expect(testsOf('packages/core/src/server/body.ts')[0]).toBe('packages/core/tests/server/body.test.ts')
  expect(testsOf('apps/web/src/components/Dialog.tsx')[1]).toBe('apps/web/tests/components/Dialog.test.tsx')
})

test('only code under a src/', () => {
  expect(isCode('apps/api/src/index.ts')).toBe(true)
  expect(isCode('apps/web/src/main.tsx')).toBe(true)
  for (const other of [
    'apps/api/tests/auth.test.ts',
    'scripts/check-tests.ts',
    'packages/db/src/types.d.ts',
    'apps/web/src/locales/es.json',
  ])
    expect(isCode(other)).toBe(false)
})

test('those without any of their tests', () => {
  const have = new Set(['apps/api/tests/a.test.ts', 'apps/users/tests/b.integration.test.ts'])
  expect(untested(['apps/api/src/a.ts', 'apps/users/src/b.ts', 'apps/api/src/c.ts', 'README.md'], (path) => have.has(path))).toEqual([
    'apps/api/src/c.ts',
  ])
})

test('the list only shrinks: new files without a test, and listed ones that have one now', () => {
  expect(compare(['a', 'b'], ['b', 'c'])).toEqual({ unlisted: ['a'], tested: ['c'] })
  expect(compare(['a'], ['a'])).toEqual({ unlisted: [], tested: [] })
})

test('a file with nothing that runs needs no test: types, data, re-exports', () => {
  expect(runs("export type User = { id: string; at: (day: Date) => string }\nimport type { X } from './x'")).toBe(false)
  expect(runs("export const LIMITS = { max: 10, names: ['a', 'b'] } as const")).toBe(false)
  expect(runs("export * from './map'\nexport { thing } from './thing'")).toBe(false)
  expect(runs('export const double = (n: number) => n * 2')).toBe(true)
  expect(runs('export function double(n: number) { return n * 2 }')).toBe(true)
  expect(runs('export const Tag = () => <b>tag</b>', true)).toBe(true)
  const sources: Record<string, string> = {
    'apps/api/src/types.ts': 'export type A = string',
    'apps/api/src/run.ts': 'export const f = () => 1',
  }
  expect(
    untested(
      Object.keys(sources),
      () => false,
      (path) => sources[path] ?? '',
    ),
  ).toEqual(['apps/api/src/run.ts'])
})
