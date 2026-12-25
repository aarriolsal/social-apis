// `bun run new-service`: on a copy of what it touches (docker-compose.yml and the contracts'
// list), what it writes and what it refuses. And that every app service is wired everywhere.
import { afterAll, describe, expect, test } from 'bun:test'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { APP_SERVICES } from '@social-apis/contracts'

const ROOT = join(import.meta.dir, '../..')
const scratch = mkdtempSync(join(tmpdir(), 'new-service-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

const copyOfRepo = () => {
  const root = mkdtempSync(join(scratch, 'root-'))
  cpSync(join(ROOT, 'docker-compose.yml'), join(root, 'docker-compose.yml'))
  mkdirSync(join(root, 'packages/contracts/src'), { recursive: true })
  cpSync(join(ROOT, 'packages/contracts/src/registry.ts'), join(root, 'packages/contracts/src/registry.ts'))
  return root
}
const run = (root: string, ...args: string[]) => {
  const done = Bun.spawnSync(['bun', 'run', join(ROOT, 'scripts/new-service.ts'), ...args], {
    env: { ...process.env, NEW_SERVICE_ROOT: root },
    stdout: 'pipe',
    stderr: 'pipe',
  })
  return { code: done.exitCode, out: done.stdout.toString() + done.stderr.toString() }
}

describe('new-service', () => {
  test('writes its folder, its name in the contracts and its service with its own credential', () => {
    const root = copyOfRepo()
    const done = run(root, 'notas', '--permission', 'archive.view')
    expect(done.code).toBe(0)
    const server = readFileSync(join(root, 'apps/notas/src/server.ts'), 'utf8')
    expect(server).toMatch(/serveService\(\{ name: 'notas', routes, port: 32\d\d, permission: 'archive.view' \}\)/)
    expect(readFileSync(join(root, 'apps/notas/package.json'), 'utf8')).toContain('"name": "@social-apis/notas"')
    expect(existsSync(join(root, 'apps/notas/tests/routes.test.ts'))).toBe(true)
    const listed = () =>
      /APP_SERVICES: readonly string\[\] = \[([^\]]*)\]/.exec(readFileSync(join(root, 'packages/contracts/src/registry.ts'), 'utf8'))![1]
    expect(listed()).toEndWith("'notas'")
    const compose = readFileSync(join(root, 'docker-compose.yml'), 'utf8')
    expect(compose).toContain("\n  notas:\n    <<: *service\n    command: ['bun', 'run', 'apps/notas/src/server.ts']")
    const port = /port: (\d+)/.exec(server)![1]
    expect(compose).toContain(`      PORT: '${port}'`)
    expect(compose).toContain('      - source: nats_notas\n        target: nats_nkey\n')
    expect(compose).toContain('  nats_notas:\n    file: ${HOME}/.local/share/social-apis/nats/notas.nk\n')
    // A second one: the next port, both in the list.
    expect(run(root, 'avisos').code).toBe(0)
    expect(readFileSync(join(root, 'apps/avisos/src/server.ts'), 'utf8')).toContain(`port: ${Number(port) + 1}, permission: null`)
    expect(listed()).toEndWith("'notas', 'avisos'")
    // The same name again.
    expect(run(root, 'notas').code).toBe(1)
  })

  test('refuses names that aren’t for a service, and unknown permissions', () => {
    const root = copyOfRepo()
    for (const name of ['admin', 'auth', 'x', 'gateway', 'media', 'Notas', '1abc', 'a.b']) {
      const done = run(root, name)
      expect(done.code).toBe(1)
    }
    expect(run(root, 'notas', '--permission', 'everything').code).toBe(1)
    expect(run(root, 'notas', '--port', '80').code).toBe(1)
    expect(existsSync(join(root, 'apps'))).toBe(false)
  })
})

// Like packages/networks' index test, for the app's own services.
describe.each(APP_SERVICES.map((name) => [name]))('app service %s', (name) => {
  const compose = readFileSync(join(ROOT, 'docker-compose.yml'), 'utf8')
  test('its folder, its service and its own credential', () => {
    expect(readFileSync(join(ROOT, `apps/${name}/src/server.ts`), 'utf8')).toContain(`serveService({ name: '${name}'`)
    expect(compose).toContain(`\n  ${name}:\n`)
    expect(compose).toContain(`      - source: nats_${name}\n        target: nats_nkey\n`)
    expect(compose).toContain(`  nats_${name}:\n    file: \${HOME}/.local/share/social-apis/nats/${name}.nk\n`)
  })
})
