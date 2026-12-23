// Telegram as its own service: its API under /api/telegram. Run with `bun run start` in this
// package; PORT changes the port.
import { serveNetwork } from '@social-apis/core/server'
import { startRecorder } from '@social-apis/db'
import { telegramApi } from './api'

// What passes through it is kept in the database (if there is one: DATABASE_URL).
startRecorder()

export default serveNetwork({ api: telegramApi, port: 3105 })
