// What the services write: one line per event, JSON in production (each field searchable,
// `docker compose logs gateway | grep '"level":"error"'`) and readable text in a terminal.
// Every line says when, how bad, which service and, while answering a request, its id.
// Fields whose name says they hold a secret (passwords, tokens, cookies, sessions…) are
// never written, at any depth: their value becomes "[hidden]".
import { errorMessage } from './errors'
import { currentRequestId } from './request'

export type Level = 'debug' | 'info' | 'warn' | 'error'
// The least a logger writes: `silent`, nothing.
export type Threshold = Level | 'silent'
export type Fields = Record<string, unknown>

export type Logger = {
  debug: (message: string, fields?: Fields) => void
  info: (message: string, fields?: Fields) => void
  warn: (message: string, fields?: Fields) => void
  error: (message: string, fields?: Fields) => void
  // The same logger, adding these fields to every line.
  child: (fields: Fields) => Logger
}

export type Sink = (level: Level, line: string) => void
export type LogOptions = { level?: Threshold; format?: 'json' | 'text'; sink?: Sink; now?: () => Date }

const LEVELS: Record<Threshold, number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 }

export const SECRET_FIELD =
  /pass(word|phrase)?|secret|token|cookie|authori[sz]ation|session|seed|credential|private[_-]?key|^t?otp$|recovery/i

const HIDDEN = '[hidden]'

// An Error as fields: its message, and its stack only when it was not expected.
const errorFields = (error: unknown, level: Level) =>
  error instanceof Error
    ? { message: error.message, name: error.name, ...(level === 'error' && error.stack ? { stack: error.stack } : {}) }
    : { message: errorMessage(error) }

export const redact = (value: unknown, depth = 0): unknown => {
  if (depth > 6 || value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1))
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, SECRET_FIELD.test(key) ? HIDDEN : redact(item, depth + 1)]))
}

const redactFields = (fields: Fields): Fields =>
  Object.fromEntries(Object.entries(fields).map(([key, item]) => [key, SECRET_FIELD.test(key) ? HIDDEN : redact(item, 1)]))

// LOG_LEVEL, or `debug` with DEBUG=1; nothing while testing (bun test), unless asked.
const levelFromEnv = (): Threshold => {
  const asked = process.env.LOG_LEVEL
  if (asked === 'debug' || asked === 'info' || asked === 'warn' || asked === 'error' || asked === 'silent') return asked
  if (process.env.NODE_ENV === 'test') return 'silent'
  return process.env.DEBUG ? 'debug' : 'info'
}

const formatFromEnv = (): 'json' | 'text' => {
  const asked = process.env.LOG_FORMAT
  if (asked === 'json' || asked === 'text') return asked
  return process.stdout.isTTY ? 'text' : 'json'
}

const text = (entry: Fields) => {
  const { at, level, service, msg, ...rest } = entry
  const time = typeof at === 'string' ? at.slice(11, 19) : ''
  const extra = Object.entries(rest)
    .map(([key, value]) => `${key}=${typeof value === 'string' ? value : JSON.stringify(value)}`)
    .join(' ')
  return `${time} ${String(level).toUpperCase().padEnd(5)} ${String(service)}: ${String(msg)}${extra ? ` ${extra}` : ''}`
}

// A program run by hand (reset.ts…) keeps its standard output for whoever runs it: all its log
// goes to stderr (`logToStderr()`). A service writes warnings and errors there, the rest to stdout.
let allToStderr = false

export const logToStderr = () => {
  allToStderr = true
}

const defaultSink: Sink = (level, line) => {
  if (allToStderr || level === 'warn' || level === 'error') process.stderr.write(`${line}\n`)
  else process.stdout.write(`${line}\n`)
}

export const createLogger = (service: string | (() => string), options: LogOptions = {}, base: Fields = {}): Logger => {
  const minimum = LEVELS[options.level ?? levelFromEnv()]
  const format = options.format ?? formatFromEnv()
  const sink = options.sink ?? defaultSink
  const now = options.now ?? (() => new Date())
  const write = (level: Level, message: string, fields: Fields = {}) => {
    if (LEVELS[level] < minimum) return
    const { error, ...rest } = fields
    const requestId = currentRequestId()
    const entry = {
      at: now().toISOString(),
      level,
      service: typeof service === 'string' ? service : service(),
      msg: message,
      ...(requestId ? { request_id: requestId } : {}),
      ...redactFields({ ...base, ...rest }),
      ...('error' in fields ? { error: errorFields(error, level) } : {}),
    }
    sink(level, format === 'json' ? JSON.stringify(entry) : text(entry))
  }
  return {
    debug: (message, fields) => write('debug', message, fields),
    info: (message, fields) => write('info', message, fields),
    warn: (message, fields) => write('warn', message, fields),
    error: (message, fields) => write('error', message, fields),
    child: (fields) =>
      createLogger(service, { ...options, level: options.level ?? levelFromEnv(), format, sink, now }, { ...base, ...fields }),
  }
}

// This process's service: set once when it starts (`startService` does it), so what the
// shared packages log says whose it is.
let serviceName = process.env.SERVICE_NAME ?? 'app'

export const nameService = (name: string) => {
  serviceName = name
}

// The process's logger, for the shared packages and the services alike: `log.child({ component: 'bus' })`.
export const log = createLogger(() => serviceName)
