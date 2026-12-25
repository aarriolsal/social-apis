// Runs the app as independent services on this computer: one process per network (on the
// port its defineApi gives) and the gateway (PORT, 3001 by default) pointing at them. Ctrl+C
// stops them all. `bun run start` instead runs everything in one process.
import { NETWORK_APIS } from '@social-apis/networks'

const SERVICES = NETWORK_APIS.map((api) => ({ id: api.id, port: api.port }))

const root = new URL('..', import.meta.url).pathname

// No bus here, so no tokens between the services: they take every request, as nobody in
// particular (SERVICE_TOKENS=off is only honoured without NATS_URL). Development only.
const run = (name: string, cmd: string[], env: Record<string, string>) => {
  const child = Bun.spawn(cmd, { cwd: root, env: { ...process.env, SERVICE_TOKENS: 'off', ...env }, stdout: 'pipe', stderr: 'pipe' })
  // Each line with the service's name in front.
  for (const stream of [child.stdout, child.stderr]) {
    void (async () => {
      const decoder = new TextDecoder()
      for await (const chunk of stream) for (const line of decoder.decode(chunk).split('\n')) if (line) console.log(`[${name}] ${line}`)
    })()
  }
  return child
}

const children = SERVICES.map(({ id, port }) => run(id, ['bun', 'run', `packages/${id}/src/server.ts`], { PORT: String(port) }))
children.push(
  run(
    'gateway',
    ['bun', 'run', 'apps/api/src/index.ts'],
    Object.fromEntries(SERVICES.map(({ id, port }) => [`${id.toUpperCase()}_SERVICE_URL`, `http://localhost:${port}`])),
  ),
)

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    for (const child of children) child.kill('SIGTERM')
    setTimeout(() => process.exit(0), 1500)
  })
}
