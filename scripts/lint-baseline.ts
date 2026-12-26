// The lint baseline: files that broke a rule when the rule came in (in .oxlintrc.json, an
// override per rule that turns it off for them). It may only shrink: this lints once without
// it and drops the files that now pass.
//
//   bun run lint:baseline           drops them from .oxlintrc.json
//   bun run lint:baseline --check   fails if any could be dropped (CI)
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type Override = { files: string[]; rules: Record<string, unknown> }
export type Failing = Map<string, Set<string>>

const ROOT = join(import.meta.dir, '..')
const CONFIG = join(ROOT, '.oxlintrc.json')
const WITHOUT = join(ROOT, '.oxlintrc.no-baseline.json')

const isConfig = (value: unknown): value is { overrides: Override[] } =>
  typeof value === 'object' &&
  value !== null &&
  'overrides' in value &&
  Array.isArray(value.overrides) &&
  value.overrides.every(
    (override: unknown) => typeof override === 'object' && override !== null && 'files' in override && 'rules' in override,
  )

// A baseline entry turns rules off for files named one by one (no globs).
export const isBaseline = (override: Override) =>
  Object.values(override.rules).every((value) => value === 'off') && override.files.every((file) => !file.includes('*'))

// `eslint(max-lines)` → `max-lines`; `typescript(no-non-null-assertion)` → `typescript/no-non-null-assertion`.
export const ruleKey = (reported: string) => {
  const [, plugin, rule] = /^([a-z-]+)\(([a-z-]+)\)$/.exec(reported) ?? []
  if (!plugin || !rule) return null
  return plugin === 'eslint' ? rule : `${plugin}/${rule}`
}

// Problems in `oxlint --format=unix` output, by rule.
export const failingOf = (output: string): Failing => {
  const failing: Failing = new Map()
  for (const line of output.split('\n')) {
    const [, file, reported] = /^([^:]+):\d+:\d+: .*\[(?:Error|Warning)\/([a-z-]+\([a-z-]+\))\]$/.exec(line) ?? []
    const rule = reported ? ruleKey(reported) : null
    if (!file || !rule) continue
    failing.set(rule, (failing.get(rule) ?? new Set()).add(file))
  }
  return failing
}

// The baseline with only what still fails; `dropped`: what could go.
export const shrink = (overrides: Override[], failing: Failing) => {
  const dropped: string[] = []
  const kept = overrides.flatMap((override) => {
    if (!isBaseline(override)) return [override]
    const rules = Object.keys(override.rules)
    const files = override.files.filter((file) => {
      const fails = rules.some((rule) => failing.get(rule)?.has(file))
      if (!fails) dropped.push(`${rules.join(', ')}: ${file}`)
      return fails
    })
    return files.length ? [{ ...override, files }] : []
  })
  return { overrides: kept, dropped }
}

const lintWithout = (config: { overrides: Override[] }) => {
  writeFileSync(WITHOUT, JSON.stringify({ ...config, overrides: config.overrides.filter((override) => !isBaseline(override)) }))
  try {
    const run = Bun.spawnSync(['bun', 'x', 'oxlint', '--type-aware', '--format=unix', '-c', WITHOUT], { cwd: ROOT, stderr: 'pipe' })
    return run.stdout.toString()
  } finally {
    rmSync(WITHOUT, { force: true })
  }
}

if (import.meta.main) {
  const config: unknown = JSON.parse(readFileSync(CONFIG, 'utf8'))
  if (!isConfig(config)) throw new Error(`${CONFIG} has no list of overrides`)
  const { overrides, dropped } = shrink(config.overrides, failingOf(lintWithout(config)))
  if (!dropped.length) {
    console.log('✓ La línea base del lint está al día')
  } else if (process.argv.includes('--check')) {
    console.error(
      `Ya cumplen la regla y siguen en la línea base de .oxlintrc.json (bun run lint:baseline los quita):\n  ${dropped.join('\n  ')}`,
    )
    process.exit(1)
  } else {
    writeFileSync(CONFIG, `${JSON.stringify({ ...config, overrides }, null, 2)}\n`)
    Bun.spawnSync(['bun', 'x', 'prettier', '--write', CONFIG], { cwd: ROOT })
    console.log(`✓ Fuera de la línea base:\n  ${dropped.join('\n  ')}`)
  }
}
