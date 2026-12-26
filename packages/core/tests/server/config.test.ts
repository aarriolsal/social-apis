import { afterEach, expect, test } from 'bun:test'
import { ConfigError } from '@social-apis/runtime'
import { serverConfig } from '../../src/server/config'

const saved = { ...process.env }
afterEach(() => {
  for (const name of ['PORT', 'DEBUG', 'SERVICE_TOKENS', 'NATS_URL']) {
    if (saved[name] === undefined) delete process.env[name]
    else process.env[name] = saved[name]
  }
})

test('read when asked, so a change is seen', () => {
  delete process.env.PORT
  expect(serverConfig().port).toBeNull()
  process.env.PORT = '3103'
  process.env.SERVICE_TOKENS = 'off'
  expect(serverConfig()).toMatchObject({ port: 3103, tokensOff: true })
})

test('a port that makes no sense stops it', () => {
  process.env.PORT = 'eighty'
  expect(() => serverConfig()).toThrow(ConfigError)
})
