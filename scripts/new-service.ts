// Adds one of the app's own services (not a network: for those, new-network): its folder in
// apps/ from scripts/service-template, its name in contracts (APP_SERVICES, so it gets a
// credential for the bus and shows in the administration) and its entry in docker-compose.yml
// with its own credential. The gateway needs nothing: the service says in its heartbeat that it
// has routes and where, and is forwarded /api/<name>/… (contracts/registry.ts).
//
//   bun run new-service <name> [--port 3201] [--permission <permission>]
//
// `--permission`: the one its routes need (packages/core/src/permissions.ts); without it,
// anyone signed in.

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { parseArgs } from 'node:util'
import { APP_SERVICES, mayBeAppService } from '@social-apis/contracts'
import { isPermission } from '@social-apis/core'
import { NETWORK_APIS } from '@social-apis/networks'

const ROOT = process.env.NEW_SERVICE_ROOT ?? join(import.meta.dir, '..')
const TEMPLATE = join(import.meta.dir, 'service-template')
const at = (path: string) => join(ROOT, path)
const read = (path: string) => readFileSync(at(path), 'utf8')
const write = (path: string, text: string) => {
  mkdirSync(dirname(at(path)), { recursive: true })
  writeFileSync(at(path), text)
}
const fail = (message: string): never => {
  console.error(`✗ ${message}`)
  process.exit(1)
}

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: { port: { type: 'string' }, permission: { type: 'string' } },
})

const networks = NETWORK_APIS.map((api) => api.id)
const name = positionals[0] ?? fail('Falta el nombre: bun run new-service <nombre> (minúsculas, números y guiones)')
if (!mayBeAppService(name, networks))
  fail(`«${name}» no vale: minúsculas, números y guiones, y que no sea una red, un servicio de la app ni una ruta de la pasarela`)
if (APP_SERVICES.includes(name) || existsSync(at(`apps/${name}`))) fail(`${name} ya existe`)

const permission = values.permission ?? null
if (permission !== null && !isPermission(permission, networks)) fail(`«${permission}» no es un permiso (packages/core/src/permissions.ts)`)

// A port of its own: the next after the app services' (from 3201), unless given.
const compose = read('docker-compose.yml')
const used = [...compose.matchAll(/PORT: '(\d+)'/g)].map((match) => Number(match[1]))
const port = Number(values.port ?? Math.max(3200, ...used.filter((each) => each > 3200 && each < 3300)) + 1)
if (!Number.isInteger(port) || port < 1024 || port > 65535) fail(`Puerto no válido: ${values.port}`)
if (used.includes(port)) fail(`El puerto ${port} ya lo usa otro servicio`)

// Its folder, from the template.
const fill = (text: string) =>
  text
    .replaceAll('__NAME__', name)
    .replaceAll('__PORT__', String(port))
    .replaceAll('__PERMISSION_TEXT__', permission ? `\`${permission}\`` : 'ninguno, cualquiera con sesión')
    .replaceAll('__PERMISSION__', permission ? `'${permission}'` : 'null')
const copy = (from: string) => {
  for (const entry of readdirSync(from)) {
    const path = join(from, entry)
    if (statSync(path).isDirectory()) copy(path)
    // `.tpl`: a test of the template, which `bun test` mustn't run there.
    else write(join('apps', name, relative(TEMPLATE, path).replace(/\.tpl$/, '')), fill(readFileSync(path, 'utf8')))
  }
}
copy(TEMPLATE)

// Its name in the contracts.
const registryPath = 'packages/contracts/src/registry.ts'
const registry = read(registryPath)
const list = /export const APP_SERVICES: readonly string\[\] = \[([^\]]*)\]/
const current = list.exec(registry) ?? fail(`No encuentro APP_SERVICES en ${registryPath}`)
const names = [
  ...current[1]
    .split(',')
    .map((each) => each.trim().replace(/^'|'$/g, ''))
    .filter(Boolean),
  name,
]
write(
  registryPath,
  registry.replace(list, `export const APP_SERVICES: readonly string[] = [${names.map((each) => `'${each}'`).join(', ')}]`),
)

// Its service and its credential in docker-compose.yml.
const service = `  # ${name} (apps/${name}, bun run new-service): its routes at /api/${name}, through the gateway.
  ${name}:
    <<: *service
    command: ['bun', 'run', 'apps/${name}/src/server.ts']
    environment:
      <<: [*database, *bus]
      PORT: '${port}'
    secrets:
      - source: nats_${name}
        target: nats_nkey
    healthcheck:
      test: ['CMD', 'bun', '-e', "fetch('http://localhost:${port}/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
      interval: 30s
      timeout: 5s
      retries: 3

`
const secret = `  nats_${name}:\n    file: \${HOME}/.local/share/social-apis/nats/${name}.nk\n`
if (!compose.includes('\nvolumes:\n') || !compose.includes('\nsecrets:\n')) fail('docker-compose.yml no tiene «volumes:» y «secrets:»')
write(
  'docker-compose.yml',
  compose.replace('\nvolumes:\n', `\n${service}volumes:\n`).replace(/\nsecrets:\n/, (found) => `${found}${secret}`),
)

console.log(
  `✓ ${name}: apps/${name}, en APP_SERVICES y en docker-compose.yml (puerto ${port}${permission ? `, permiso ${permission}` : ''})`,
)
console.log(`Ahora:
  bun install
  bun run nats:setup && docker compose kill -s HUP nats
  docker compose up -d --build ${name}
y sus rutas están en /api/${name} (la pasarela lo encuentra sola).`)
