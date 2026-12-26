import { describe, expect, mock, test } from 'bun:test'

const done: string[] = []
let connected = true
await mock.module('@social-apis/db', () => ({
  databaseConfigured: () => true,
  forgetUserData: async (_db: unknown, id: string) => void done.push(`data ${id}`),
}))
await mock.module('@social-apis/accounts', () => ({ forgetUserAccounts: (id: string) => void done.push(`accounts ${id}`) }))
await mock.module('../src/auth', () => ({ forgetCurrentUser: () => void done.push('forget') }))
await mock.module('../src/library', () => ({ currentDatabase: () => (connected ? {} : null) }))
const { handleUserEvent } = await import('../src/userEvents')

const USER = '0b8e3a52-3f1e-4c55-9d43-8f8d5d1b2c3a'
const event = (kind: string, id = USER) => ({ v: 1, kind, id, at: '2026-12-25T12:00:00.000Z' })

describe('what the users service tells the gateway', () => {
  test('a deleted user: their data and accounts go, and who is who is asked again', async () => {
    done.length = 0
    await handleUserEvent(event('user-deleted'))
    expect(done).toEqual(['forget', `data ${USER}`, `accounts ${USER}`])
  })

  test('any other change only makes it ask again', async () => {
    done.length = 0
    await handleUserEvent(event('user-updated'))
    await handleUserEvent(event('role-changed', 'editor'))
    expect(done).toEqual(['forget', 'forget'])
  })

  test('without the database yet it fails, so the event comes back later', async () => {
    connected = false
    await expect(handleUserEvent(event('user-deleted'))).rejects.toThrow('not connected')
    connected = true
  })

  test('something it doesn’t understand is dropped (not retried for ever)', async () => {
    done.length = 0
    for (const bad of [
      null,
      { v: 2, kind: 'user-deleted', id: USER, at: '2026-12-25T12:00:00Z' },
      event('user-deleted', '../etc'),
      event('exploded'),
    ])
      await handleUserEvent(bad)
    expect(done).toEqual([])
  })
})
