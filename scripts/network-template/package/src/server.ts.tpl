// __NAME__ as its own service: its API under /api/__ID__. Run with `bun run start` in this
// package; PORT changes the port.
__SERVER_IMPORTS__import { serveNetwork } from '@social-apis/core/server'
import { startRecorder } from '@social-apis/db'
import { __CAMEL__Api } from './api'

// What passes through it is kept in the database (if there is one: DATABASE_URL).
startRecorder()

export default serveNetwork({ api: __CAMEL__Api__SERVER_OPTIONS__ })
