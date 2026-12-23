// X as its own service: its API under /api/x and its account under /api/accounts
// (with its own Chrome). Run with `bun run start` in this package; PORT changes the port.
import { accountRoutesFor, closeAllBrowsers } from '@social-apis/browser'
import { serveNetwork } from '@social-apis/core/server'
import { startRecorder } from '@social-apis/db'
import { xApi } from './api'

// What passes through it is kept in the database (if there is one: DATABASE_URL).
startRecorder()

export default serveNetwork({ api: xApi, port: 3103, accounts: accountRoutesFor(['x']), onStop: closeAllBrowsers })
