import { expect, test } from 'bun:test'
import { runAsUser } from '@social-apis/core/server'
import { routes } from '../src/routes'

test('says who it answers', async () => {
  const user = '00000000-0000-4000-8000-000000000001'
  const answer = await runAsUser(user, () => routes.request('/'))
  expect(await answer.json()).toEqual({ service: '__NAME__', user })
})
