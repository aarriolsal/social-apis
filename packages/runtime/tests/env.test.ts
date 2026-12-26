import { expect, test } from 'bun:test'
import { ConfigError, readConfig } from '../src/env'

test('values, and their defaults when not set or empty', () => {
  const config = readConfig(
    (env) => ({
      port: env.port('PORT', 3001),
      pace: env.int('PACE', 3000, { min: 0 }),
      worker: env.flag('WORKER'),
      off: env.flag('OFF'),
      name: env.string('NAME', 'gateway'),
      missing: env.string('MISSING', undefined),
      url: env.url('URL', undefined),
      format: env.oneOf('FORMAT', ['json', 'text'], 'text'),
    }),
    { PORT: '3010', PACE: ' 500 ', WORKER: 'true', OFF: '0', NAME: '', URL: 'https://example.org/app/', FORMAT: 'json' },
  )
  expect(config).toEqual({
    port: 3010,
    pace: 500,
    worker: true,
    off: false,
    name: 'gateway',
    missing: undefined,
    url: 'https://example.org/app',
    format: 'json',
  })
})

test('every problem at once, naming the variable but never showing its value', () => {
  const source = { PORT: '99999', PACE: '-1', WORKER: 'yes', URL: 'ftp://secret-host', FORMAT: 'xml', COUNT: '1.5' }
  let error: unknown
  try {
    readConfig(
      (env) => ({
        port: env.port('PORT', 1),
        pace: env.int('PACE', 1, { min: 0 }),
        worker: env.flag('WORKER'),
        url: env.url('URL', undefined),
        format: env.oneOf('FORMAT', ['json', 'text'], 'text'),
        count: env.int('COUNT', 1),
      }),
      source,
    )
  } catch (caught) {
    error = caught
  }
  expect(error).toBeInstanceOf(ConfigError)
  const { problems, message } = error as ConfigError
  expect(problems).toEqual([
    'PORT must be a whole number from 1 to 65535',
    'PACE must be a whole number from 0',
    'WORKER must be 1 or 0',
    'URL must be an http(s) URL',
    'FORMAT must be one of json, text',
    'COUNT must be a whole number',
  ])
  expect(message).not.toContain('secret-host')
  expect(message).not.toContain('99999')
})
