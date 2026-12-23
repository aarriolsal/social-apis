// Telegram as its own service: its API under /api/telegram. Run with `bun run start` in this
// package; PORT changes the port.
import { serveNetwork } from '@social-apis/core/server'
import { telegramApi } from './api'

export default serveNetwork({ api: telegramApi, port: 3105 })
