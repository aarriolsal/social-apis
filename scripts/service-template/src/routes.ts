// The routes of __NAME__, under /api/__NAME__ (the gateway forwards them here only with a valid
// token for this service). `requestUser()`: who the request is from (null: the default user).

import { Hono } from 'hono'
import { requestUser } from '@social-apis/core/server'

export const routes = new Hono()

routes.get('/', (context) => context.json({ service: '__NAME__', user: requestUser() }))
