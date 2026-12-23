// X as its own service: its API under /api/x and its account under /api/accounts
// (with its own Chrome). Run with `bun run start` in this package; PORT changes the port.
import { accountRoutesFor, closeAllBrowsers } from '@social-apis/browser'
import { serveNetwork } from '@social-apis/core/server'
import { xApi } from './api'

export default serveNetwork({ api: xApi, port: 3103, accounts: accountRoutesFor(['x']), onStop: closeAllBrowsers })
