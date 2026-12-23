// Threads as its own service: its API under /api/threads and its account under /api/accounts
// (with its own Chrome). Run with `bun run start` in this package; PORT changes the port.
import { accountRoutesFor, closeAllBrowsers } from '@social-apis/browser'
import { serveNetwork } from '@social-apis/core/server'
import { threadsApi } from './api'

export default serveNetwork({ api: threadsApi, port: 3101, accounts: accountRoutesFor(['threads']), onStop: closeAllBrowsers })
