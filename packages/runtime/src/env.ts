// A service's configuration, from its environment, read in one place and checked when it
// starts: a value that makes no sense stops it at once, saying every problem together, rather
// than failing later where it is used. Each app has its `src/config.ts`:
//
//   export const config = readConfig((env) => ({
//     port: env.port('PORT', 3001),
//     worker: env.flag('JOBS_WORKER'),
//   }))
//
// Nothing here is ever printed but the names and what is wrong with them.

export type Env = {
  // Text, or `fallback` when not set (empty counts as not set).
  string: <T extends string | undefined>(name: string, fallback: T) => string | T
  // A whole number within [min, max].
  int: (name: string, fallback: number, range?: { min?: number; max?: number }) => number
  port: (name: string, fallback: number) => number
  // On with `1` or `true`; off with `0`, `false` or nothing.
  flag: (name: string) => boolean
  // An http(s) URL, without a trailing slash.
  url: <T extends string | undefined>(name: string, fallback: T) => string | T
  oneOf: <const T extends string>(name: string, values: readonly T[], fallback: T) => T
}

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Configuration: ${problems.join('; ')}`)
    this.name = 'ConfigError'
  }
}

type Source = Record<string, string | undefined>

const envReader = (source: Source, problems: string[]): Env => {
  const raw = (name: string) => {
    const value = source[name]?.trim()
    return value ? value : undefined
  }
  const int: Env['int'] = (name, fallback, { min = -Infinity, max = Infinity } = {}) => {
    const value = raw(name)
    if (value === undefined) return fallback
    const number = Number(value)
    if (!Number.isInteger(number) || number < min || number > max) {
      problems.push(
        `${name} must be a whole number${Number.isFinite(min) ? ` from ${min}` : ''}${Number.isFinite(max) ? ` to ${max}` : ''}`,
      )
      return fallback
    }
    return number
  }
  return {
    string: (name, fallback) => raw(name) ?? fallback,
    int,
    port: (name, fallback) => int(name, fallback, { min: 1, max: 65_535 }),
    flag: (name) => {
      const value = raw(name)?.toLowerCase()
      if (value === undefined || value === '0' || value === 'false') return false
      if (value === '1' || value === 'true') return true
      problems.push(`${name} must be 1 or 0`)
      return false
    },
    url: (name, fallback) => {
      const value = raw(name)
      if (value === undefined) return fallback
      try {
        const url = new URL(value)
        if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('not http')
        return value.replace(/\/+$/, '')
      } catch {
        problems.push(`${name} must be an http(s) URL`)
        return fallback
      }
    },
    oneOf: (name, values, fallback) => {
      const value = raw(name)
      if (value === undefined) return fallback
      const found = values.find((each) => each === value)
      if (found === undefined) problems.push(`${name} must be one of ${values.join(', ')}`)
      return found ?? fallback
    },
  }
}

// Reads it now; throws a ConfigError with every problem if anything is off.
export const readConfig = <T>(read: (env: Env) => T, source: Source = process.env): T => {
  const problems: string[] = []
  const config = read(envReader(source, problems))
  if (problems.length) throw new ConfigError(problems)
  return config
}
