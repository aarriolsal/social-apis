// TikTok as its own service: its API under /api/tiktok and its account under /api/accounts
// (with its own Chrome). Run with `bun run start` in this package; PORT changes the port.
import { accountRoutesFor, closeAllBrowsers } from '@social-apis/browser'
import { serveNetwork } from '@social-apis/core/server'
import { tiktokApi } from './api'

export default serveNetwork({ api: tiktokApi, port: 3104, accounts: accountRoutesFor(['tiktok']), onStop: closeAllBrowsers })
