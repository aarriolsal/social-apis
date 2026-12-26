import { expect, test } from 'bun:test'
import { failingOf, isBaseline, ruleKey, shrink } from '../lint-baseline'

test('rule names as the config writes them', () => {
  expect(ruleKey('eslint(max-lines)')).toBe('max-lines')
  expect(ruleKey('typescript(no-non-null-assertion)')).toBe('typescript/no-non-null-assertion')
  expect(ruleKey('import(no-cycle)')).toBe('import/no-cycle')
  expect(ruleKey('nonsense')).toBeNull()
})

test('reads which files fail which rule', () => {
  const failing = failingOf(
    [
      'apps/api/src/admin.ts:1:1: File has too many lines (640). [Error/eslint(max-lines)]',
      'apps/api/src/admin.ts:9:3: Forbidden non-null assertion. [Error/typescript(no-non-null-assertion)]',
      'packages/x/src/map.ts:1:1: File has too many lines (769). [Error/eslint(max-lines)]',
      '',
      'Found 3 errors.',
    ].join('\n'),
  )
  expect([...(failing.get('max-lines') ?? [])]).toEqual(['apps/api/src/admin.ts', 'packages/x/src/map.ts'])
  expect([...(failing.get('typescript/no-non-null-assertion') ?? [])]).toEqual(['apps/api/src/admin.ts'])
})

test('only overrides naming files one by one, all turned off, are the baseline', () => {
  expect(isBaseline({ files: ['a.ts'], rules: { 'max-lines': 'off' } })).toBe(true)
  expect(isBaseline({ files: ['**/tests/**'], rules: { 'max-lines': 'off' } })).toBe(false)
  expect(isBaseline({ files: ['a.ts'], rules: { 'no-restricted-imports': ['error', {}] } })).toBe(false)
})

test('the baseline keeps what still fails and drops the rest, never the other overrides', () => {
  const rules = { files: ['apps/web/**'], rules: { 'react/rules-of-hooks': 'error' } }
  const { overrides, dropped } = shrink(
    [rules, { files: ['a.ts', 'b.ts'], rules: { 'max-lines': 'off' } }, { files: ['c.ts'], rules: { 'no-console': 'off' } }],
    new Map([['max-lines', new Set(['a.ts'])]]),
  )
  expect(overrides).toEqual([rules, { files: ['a.ts'], rules: { 'max-lines': 'off' } }])
  expect(dropped).toEqual(['max-lines: b.ts', 'no-console: c.ts'])
})
