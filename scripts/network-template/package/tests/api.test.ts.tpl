import { expect, test } from 'bun:test'
import { __CAMEL__Api } from '../src/api'

test('an impossible @name is not found, without asking __NAME__', async () => {
  const answer = await __CAMEL__Api.routes.request('/users/no%20vale')
  expect(answer.status).toBe(404)
})
