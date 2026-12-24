// TikTok as its own service: its API under /api/tiktok and its account under /api/accounts.
// Run with `bun run start` in this package; PORT changes the port.
import { accountRoutesFor } from '@social-apis/accounts'
import { serveNetwork } from '@social-apis/core/server'
import { startRecorder } from '@social-apis/db'
import { tiktokApi } from './api'

// What passes through it is kept in the database (if there is one: DATABASE_URL).
startRecorder()

export default serveNetwork({ api: tiktokApi, port: 3104, accounts: accountRoutesFor(['tiktok']) })
