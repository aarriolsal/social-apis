import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runAsUser } from '@social-apis/core/server'

import { accountsStatus, adoptAccounts, disconnectAccount, forgetUserAccounts, isConnected, sessionOf } from '../src/accounts'

// A DATA_DIR of its own: never the real one.
const dir = mkdtempSync(join(tmpdir(), 'social-apis-accounts-'))
const before = process.env.DATA_DIR
process.env.DATA_DIR = dir

const ANA = '11111111-1111-4111-8111-111111111111'
const BEA = '22222222-2222-4222-8222-222222222222'

afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
  if (before === undefined) delete process.env.DATA_DIR
  else process.env.DATA_DIR = before
})

describe('each user has their own accounts', () => {
  test('the accounts from before become the default user’s', () => {
    writeFileSync(join(dir, 'session-x.json'), JSON.stringify({ auth_token: 'a', ct0: 'b' }))
    writeFileSync(
      join(dir, 'account-x.json'),
      JSON.stringify({ user_id: '1', username: 'ana', connected_at: 'now', checked_at: null, status: 'ok' }),
    )
    adoptAccounts(ANA)
    expect(runAsUser(ANA, () => isConnected('x'))).toBe(true)
    expect(runAsUser(ANA, () => sessionOf('x'))).toEqual({ auth_token: 'a', ct0: 'b' })
    expect(statSync(join(dir, 'users', ANA, 'session-x.json')).mode & 0o777).toBe(0o600)
    expect(statSync(join(dir, 'users', ANA)).mode & 0o777).toBe(0o700)
  })

  test('another user, or nobody, doesn’t see them', () => {
    expect(runAsUser(BEA, () => isConnected('x'))).toBe(false)
    expect(() => runAsUser(BEA, () => sessionOf('x'))).toThrow('Connect')
    expect(runAsUser(null, () => isConnected('x'))).toBe(false)
    expect(runAsUser(BEA, () => accountsStatus(['x'])[0].connected)).toBe(false)
    expect(runAsUser(ANA, () => accountsStatus(['x'])[0].username)).toBe('ana')
  })

  test('disconnecting or removing a user forgets only theirs', () => {
    writeFileSync(join(dir, 'session-tiktok.json'), JSON.stringify({ sessionid: 's' }))
    writeFileSync(
      join(dir, 'account-tiktok.json'),
      JSON.stringify({ user_id: null, username: null, connected_at: 'now', checked_at: null, status: 'ok' }),
    )
    adoptAccounts(BEA)
    runAsUser(ANA, () => disconnectAccount('x'))
    expect(runAsUser(ANA, () => isConnected('x'))).toBe(false)
    expect(runAsUser(BEA, () => isConnected('tiktok'))).toBe(true)
    forgetUserAccounts(BEA)
    expect(runAsUser(BEA, () => isConnected('tiktok'))).toBe(false)
  })
})
