// The __NAME__ service: its routes (routes.ts) at /api/__NAME__, through the gateway, which
// finds it by its heartbeat (contracts/registry.ts). Made with `bun run new-service`.

import { serveService } from '@social-apis/core/server'
import { routes } from './routes'

export default serveService({ name: '__NAME__', routes, port: __PORT__, permission: __PERMISSION__ })
