// One way to name files, checked by `bun run check`: modules in camelCase (`mediaArchive.ts`),
// React components in PascalCase (`FeedPost.tsx`; `index.tsx` and `main.tsx` are entry points),
// and the programs in scripts/ in kebab-case, like the commands they are (`nats-setup.ts`).
// Tests and templates are named after the file they test or make; a tool's configuration
// (`vite.config.ts`) as the tool asks.

import { basename } from 'node:path'

const MODULE = /^[a-z][A-Za-z0-9]*$/
const COMPONENT = /^[A-Z][A-Za-z0-9]*$/
const PROGRAM = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/
const ENTRY_POINTS = new Set(['index', 'main'])

// What's left of a file's name once its test and template endings are gone.
const stem = (file: string) =>
  basename(file)
    .replace(/\.tpl$/, '')
    .replace(/(\.integration)?\.test(?=\.tsx?$)/, '')
    .replace(/\.d(?=\.ts$)/, '')
    .replace(/\.tsx?$/, '')

const isProgram = (file: string) => /^scripts\/(tests\/)?[^/]+\.ts$/.test(file)
const TOOL_CONFIG = /^[a-z]+\.config$/

export const wrongName = (file: string): string | null => {
  if (!/\.tsx?(\.tpl)?$/.test(file)) return null
  const name = stem(file)
  if (TOOL_CONFIG.test(name)) return null
  if (isProgram(file)) return PROGRAM.test(name) ? null : 'a program in scripts/ is named in kebab-case'
  if (/\.tsx(\.tpl)?$/.test(file) && !file.endsWith('.test.tsx'))
    return COMPONENT.test(name) || ENTRY_POINTS.has(name) ? null : 'a component is named in PascalCase'
  return MODULE.test(name) || COMPONENT.test(name) ? null : 'a module is named in camelCase'
}

if (import.meta.main) {
  const files = Bun.spawnSync(['git', 'ls-files', '--cached', '--others', '--exclude-standard'], { cwd: `${import.meta.dir}/..` })
    .stdout.toString()
    .split('\n')
    .filter((file) => /^(apps|packages|scripts)\//.test(file))
  const wrong = files.flatMap((file) => {
    const why = wrongName(file)
    return why ? [`  ${file}: ${why}`] : []
  })
  if (wrong.length) {
    console.error(`Names that don't follow the convention (scripts/check-names.ts):\n${wrong.join('\n')}`)
    process.exit(1)
  }
  console.log(`✓ ${files.length} files, named by the convention`)
}
