import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { Hono } from 'hono'

// Who the request's user is, as the database would answer.
let user = { id: '1', username: 'admin', name: 'Admin', role: 'admin', is_default: true, disabled_at: null as string | null }
mock.module('@social-apis/db', () => ({ defaultUser: async () => user }))
const { forgetCurrentUser, requireAdmin } = await import('./auth')

const app = (database: unknown) => {
  const routes = new Hono()
  routes.use(
    '*',
    requireAdmin(() => database as never),
  )
  routes.get('/', (context) => context.text('ok'))
  return routes
}

describe('the administration', () => {
  beforeEach(forgetCurrentUser)

  test('needs the database', async () => {
    expect((await app(null).request('/')).status).toBe(503)
  })

  test('lets administrators in', async () => {
    expect((await app({}).request('/')).status).toBe(200)
  })

  test('refuses users and disabled administrators', async () => {
    user = { ...user, role: 'user' }
    expect((await app({}).request('/')).status).toBe(403)
    forgetCurrentUser()
    user = { ...user, role: 'admin', disabled_at: '2026-01-01T00:00:00Z' }
    expect((await app({}).request('/')).status).toBe(403)
  })
})
