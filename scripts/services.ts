// Runs the app as independent services on this computer: one process per network
// (ports 3101-3105) and the gateway (PORT, 3001 by default) pointing at them. Ctrl+C stops
// them all. `bun run start` instead runs everything in one process.

const SERVICES = [
  { id: 'threads', port: 3101 },
  { id: 'instagram', port: 3102 },
  { id: 'x', port: 3103 },
  { id: 'tiktok', port: 3104 },
  { id: 'telegram', port: 3105 },
]

const root = new URL('..', import.meta.url).pathname

const run = (name: string, cmd: string[], env: Record<string, string>) => {
  const child = Bun.spawn(cmd, { cwd: root, env: { ...process.env, ...env }, stdout: 'pipe', stderr: 'pipe' })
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
