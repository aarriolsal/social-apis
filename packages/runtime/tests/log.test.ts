import { expect, spyOn, test } from 'bun:test'
import { createLogger, log, logToStderr, nameService, redact, type Level } from '../src/log'
import { runInRequest } from '../src/request'

const capture = (level: Level = 'debug', format: 'json' | 'text' = 'json') => {
  const lines: { level: Level; line: string }[] = []
  const now = () => new Date('2026-12-26T10:00:00.000Z')
  const log = createLogger('gateway', { level, format, now, sink: (lineLevel, line) => lines.push({ level: lineLevel, line }) })
  return { log, lines, json: () => lines.map(({ line }) => JSON.parse(line) as Record<string, unknown>) }
}

test('one JSON line per event: when, how bad, which service, what, and its fields', () => {
  const { log, json } = capture()
  log.info('Backup made', { bytes: 120, name: 'a.dump.age' })
  expect(json()).toEqual([
    { at: '2026-12-26T10:00:00.000Z', level: 'info', service: 'gateway', msg: 'Backup made', bytes: 120, name: 'a.dump.age' },
  ])
})

test('below its level, nothing; warnings and errors go apart from the rest', () => {
  const { log, lines } = capture('warn')
  log.debug('d')
  log.info('i')
  log.warn('w')
  log.error('e')
  expect(lines.map((line) => line.level)).toEqual(['warn', 'error'])
})

test('fields named like a secret are hidden, at any depth, and the rest are kept', () => {
  const { log, json } = capture()
  log.info('Signed in', {
    user: 'u1',
    password: 'hunter2',
    headers: { cookie: 'a=b', Authorization: 'Bearer x', accept: 'json' },
    list: [{ session_token: 'abc', id: 1 }],
    nats_seed: 'SUxx',
  })
  const [entry] = json()
  expect(entry).toMatchObject({
    user: 'u1',
    password: '[hidden]',
    headers: { cookie: '[hidden]', Authorization: '[hidden]', accept: 'json' },
    list: [{ session_token: '[hidden]', id: 1 }],
    nats_seed: '[hidden]',
  })
  expect(JSON.stringify(entry)).not.toContain('hunter2')
  expect(redact({ status_code: 404, code: 'not_found' })).toEqual({ status_code: 404, code: 'not_found' })
})

test('an error: its message always, its stack only when it is an error', () => {
  const { log, json } = capture()
  log.warn('Retrying', { error: new Error('timeout') })
  log.error('Crashed', { error: new TypeError('bad') })
  log.error('Odd', { error: 'thrown text' })
  const [warn, crash, odd] = json()
  expect(warn.error).toEqual({ message: 'timeout', name: 'Error' })
  expect(crash.error).toMatchObject({ message: 'bad', name: 'TypeError' })
  expect(String((crash.error as { stack: string }).stack)).toContain('TypeError: bad')
  expect(odd.error).toEqual({ message: 'thrown text' })
})

test('lines written while answering a request carry its id; a child adds its fields', async () => {
  const { log, json } = capture()
  const jobs = log.child({ component: 'jobs' })
  await runInRequest('req-12345678', async () => {
    await Bun.sleep(1)
    jobs.info('Asked')
  })
  jobs.info('Alone')
  expect(json()).toEqual([
    expect.objectContaining({ msg: 'Asked', request_id: 'req-12345678', component: 'jobs' }),
    expect.objectContaining({ msg: 'Alone', component: 'jobs' }),
  ])
  expect(json()[1]).not.toHaveProperty('request_id')
})

test('in a terminal, readable text', () => {
  const { log, lines } = capture('debug', 'text')
  log.warn('Bus disconnected', { retry_s: 5 })
  expect(lines[0].line).toBe('10:00:00 WARN  gateway: Bus disconnected retry_s=5')
})

test("the process's logger says the service it was named, from then on", () => {
  const lines: string[] = []
  const shared = createLogger(() => name, { level: 'info', format: 'json', sink: (_, line) => lines.push(line) })
  let name = 'app'
  shared.info('before')
  name = 'auth'
  shared.info('after')
  expect(lines.map((line) => (JSON.parse(line) as { service: string }).service)).toEqual(['app', 'auth'])
  expect(typeof log.info).toBe('function')
  expect(() => nameService('gateway')).not.toThrow()
})

test('silent writes nothing, not even errors', () => {
  const lines: string[] = []
  const quiet = createLogger('gateway', { level: 'silent', sink: (_, line) => lines.push(line) })
  quiet.error('boom')
  expect(lines).toEqual([])
})

test('a program run by hand sends all its log to stderr, keeping stdout for its output', () => {
  const written: { to: string; line: string }[] = []
  const out = spyOn(process.stdout, 'write').mockImplementation((line) => (written.push({ to: 'out', line: String(line) }), true))
  const err = spyOn(process.stderr, 'write').mockImplementation((line) => (written.push({ to: 'err', line: String(line) }), true))
  try {
    const plain = createLogger('auth', { level: 'info', format: 'json' })
    plain.info('before')
    logToStderr()
    plain.info('after')
  } finally {
    out.mockRestore()
    err.mockRestore()
  }
  expect(written.map(({ to }) => to)).toEqual(['out', 'err'])
})
