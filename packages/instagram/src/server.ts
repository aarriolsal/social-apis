// Instagram as its own service: its API under /api/instagram and its account under /api/accounts
// Run with `bun run start` in this package; PORT changes the port.
import { accountRoutesFor } from '@social-apis/accounts'
import { serveNetwork } from '@social-apis/core/server'
import { startRecorder } from '@social-apis/db'
import { instagramApi } from './api'

// What passes through it is kept in the database (if there is one: DATABASE_URL).
startRecorder()

export default serveNetwork({ api: instagramApi, port: 3102, accounts: accountRoutesFor(['instagram']) })
