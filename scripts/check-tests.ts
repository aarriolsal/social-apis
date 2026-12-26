// Every file of code has its test, at the same path under tests/ (CLAUDE.md, «Tests»):
// src/<path>/<file>.ts → tests/<path>/<file>.test.ts (or .integration.test.ts). The files that
// had none when this started are listed in scripts/untested.json; that list only shrinks, like
// the lint's baseline. A file with nothing that runs (only types, data or re-exports) needs none.
//
//   bun run tests:check            fails if a file without a test isn't listed, or a listed one has its test now
//   bun run tests:check --update   takes off the list the files that have their test now

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dir, '..')
const LIST = join(import.meta.dir, 'untested.json')

// The tests a file of code may have, by the convention.
export const testsOf = (file: string): string[] => {
  const [pkg, rest] = file.split('/src/')
  if (!pkg || rest === undefined) return []
  const base = rest.replace(/\.tsx?$/, '')
  return [`${pkg}/tests/${base}.test.ts`, `${pkg}/tests/${base}.test.tsx`, `${pkg}/tests/${base}.integration.test.ts`]
}

// Code under some package's src/ (not type declarations).
export const isCode = (file: string) => /^(apps|packages)\/[^/]+\/src\/.+\.tsx?$/.test(file) && !file.endsWith('.d.ts')

// Whether some of it runs: a function or a class left once its types are gone.
const transpilers = { ts: new Bun.Transpiler({ loader: 'ts' }), tsx: new Bun.Transpiler({ loader: 'tsx' }) }
export const runs = (source: string, tsx = false) =>
  /=>|\bfunction\b|\bclass\b/.test((tsx ? transpilers.tsx : transpilers.ts).transformSync(source))

export const untested = (
  files: string[],
  exists: (path: string) => boolean,
  read: (path: string) => string = () => 'const run = () => 0',
) =>
  files
    .filter(isCode)
    .filter((file) => !testsOf(file).some(exists))
    .filter((file) => runs(read(file), file.endsWith('.tsx')))

// What's wrong with the list: files without a test not on it, and files on it that have one.
export const compare = (now: string[], listed: string[]) => ({
  unlisted: now.filter((file) => !listed.includes(file)),
  tested: listed.filter((file) => !now.includes(file)),
})

if (import.meta.main) {
  const files = Bun.spawnSync(['git', 'ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT })
    .stdout.toString()
    .split('\n')
  const now = untested(
    files,
    (path) => existsSync(join(ROOT, path)),
    (path) => readFileSync(join(ROOT, path), 'utf8'),
  )
  const listed: string[] = existsSync(LIST) ? JSON.parse(readFileSync(LIST, 'utf8')) : []
  const { unlisted, tested } = compare(now, listed)
  if (process.argv.includes('--update')) {
    writeFileSync(
      LIST,
      `${JSON.stringify(
        listed.filter((file) => now.includes(file)),
        null,
        2,
      )}\n`,
    )
    console.log(tested.length ? `✓ They have their test now:\n${tested.map((file) => `  ${file}`).join('\n')}` : '✓ Nothing to take off')
    if (unlisted.length) console.error(`Still without a test (write it; never add them to the list):\n${unlisted.join('\n')}`)
    process.exit(unlisted.length ? 1 : 0)
  }
  if (unlisted.length)
    console.error(`Files of code without their test (tests/<path>/<file>.test.ts):\n${unlisted.map((file) => `  ${file}`).join('\n')}`)
  if (tested.length)
    console.error(`They have their test now: bun run tests:check --update\n${tested.map((file) => `  ${file}`).join('\n')}`)
  if (unlisted.length || tested.length) process.exit(1)
  console.log(`✓ Every file of code has its test (${listed.length} still listed in scripts/untested.json)`)
}
