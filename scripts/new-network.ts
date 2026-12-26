// Adds a network: its package, its folder in the web and everything that lists the networks,
// from scripts/network-template. What it writes compiles, passes the tests and shows up in the
// app; then only its real requests are left (src/fetch.ts, src/types.ts, src/map.ts).
//
//   bun run new-network <id> [--name "Mastodon"] [--color "#6364ff"] [--url https://mastodon.social]
//                            [--tagline "…"] [--example Gargron] [--account <domain of its cookies>]
//                            [--type media|text]
//
// `--type`: `media` for networks of photos and videos (its profile, a grid; Instagram, TikTok),
// `text` for networks of posts to read (its profile, a list; X, Threads, Telegram). Default: text.
//
// The name, colour and line of a network in «Próximamente» are taken from there.

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { parseArgs } from 'node:util'

const ROOT = join(import.meta.dir, '..')
const TEMPLATE = join(import.meta.dir, 'network-template')
const at = (path: string) => join(ROOT, path)
const read = (path: string) => readFileSync(at(path), 'utf8')
const write = (path: string, text: string) => {
  mkdirSync(dirname(at(path)), { recursive: true })
  writeFileSync(at(path), text)
}
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const fail = (message: string): never => {
  console.error(`✗ ${message}`)
  process.exit(1)
}

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: {
    name: { type: 'string' },
    color: { type: 'string' },
    url: { type: 'string' },
    tagline: { type: 'string' },
    example: { type: 'string' },
    account: { type: 'string' },
    type: { type: 'string' },
  },
})

const id = positionals[0] ?? fail('Falta el id de la red: bun run new-network <id> (minúsculas, sin espacios)')
if (!/^[a-z][a-z0-9]{1,20}$/.test(id)) fail(`«${id}» no vale como id: minúsculas y números, empezando por una letra`)
if (existsSync(at(`packages/${id}`)) || existsSync(at(`apps/web/src/networks/${id}`))) fail(`${id} ya existe`)

// What «Próximamente» already says of it.
const upcomingPath = 'apps/web/src/networks/upcoming.ts'
const upcomingLine = read(upcomingPath)
  .split('\n')
  .find((line) => line.includes(`id: '${id}'`))
const upcoming = (field: string) => upcomingLine?.match(new RegExp(`${field}: '([^']*)'`))?.[1]

const name = values.name ?? upcoming('name') ?? id[0].toUpperCase() + id.slice(1)
const color = values.color ?? upcoming('color') ?? '#6f6f6f'
const url = (values.url ?? `https://${id}.com`).replace(/\/$/, '')
const host = new URL(url).hostname.replace(/^www\./, '')
const tagline = values.tagline ?? upcoming('tagline') ?? `Perfiles y posts de ${name}.`
const example = values.example ?? id
const account = values.account?.replace(/^\./, '')
if (!/^#[0-9a-f]{6}$/i.test(color)) fail(`El color va como #rrggbb («${color}»)`)
const type = values.type ?? 'text'
if (type !== 'media' && type !== 'text') fail(`--type es media o text («${type}»)`)

// The next free port after the other services'.
const ports = readdirSync(at('packages')).flatMap((dir) => {
  const api = at(`packages/${dir}/src/api.ts`)
  const port = existsSync(api) ? readFileSync(api, 'utf8').match(/\n\s+port: (\d+),/)?.[1] : undefined
  return port ? [Number(port)] : []
})
const port = Math.max(3100, ...ports) + 1

const pascal = id[0].toUpperCase() + id.slice(1)
const tokens: Record<string, string> = {
  __ID__: id,
  __NAME__: name,
  __PASCAL__: pascal,
  __CAMEL__: id,
  __UPPER__: id.toUpperCase(),
  __COLOR__: color,
  __URL__: url,
  __HOST__: host,
  __HOSTRE__: host.replace(/\./g, '\\.'),
  __PORT__: String(port),
  __TAGLINE__: tagline.replace(/'/g, "\\'"),
  __EXAMPLE__: example,
  __TYPE__: type,
  __GRID__: type === 'media' ? "\n  grid: 'square'," : '',
  __SERVER_IMPORTS__: account ? "import { accountRoutesFor } from '@social-apis/accounts'\n" : '',
  __SERVER_OPTIONS__: account ? `, accounts: accountRoutesFor(['${id}'])` : '',
  __WEB_ACCOUNT__: account
    ? `\n  // Its card in «Perfil» → «Cuentas»: what connecting it adds and where to log in.\n  account: { unlocks: 'Lo que solo se ve con sesión.', login: '${url}/login' },`
    : '',
}
const fill = (text: string) => text.replace(/__[A-Z_]+?__/g, (token) => tokens[token] ?? token)

const filesIn = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry)
    return statSync(path).isDirectory() ? filesIn(path) : [path]
  })

const created: string[] = []
const copy = (from: string, to: string) => {
  for (const file of filesIn(join(TEMPLATE, from))) {
    const target = join(to, fill(relative(join(TEMPLATE, from), file)).replace(/\.tpl$/, ''))
    write(target, fill(readFileSync(file, 'utf8')))
    created.push(target)
  }
}
copy('package', `packages/${id}`)
copy('web', `apps/web/src/networks/${id}`)

// ---------------------------------------------------------------- the lists of networks

const edit = (path: string, change: (text: string) => string) => {
  const before = read(path)
  const after = change(before)
  if (after === before) fail(`No he sabido añadirla a ${path}: hazlo a mano (docs/ADDING_A_NETWORK.md)`)
  write(path, after)
  console.log(`  ~ ${path}`)
}
const addDependency = (path: string, field: string) =>
  edit(path, (text) => {
    const json: unknown = JSON.parse(text)
    if (!isRecord(json)) return fail(`${path} is not a package.json`)
    const listed = isRecord(json[field]) ? json[field] : {}
    json[field] = Object.fromEntries(
      Object.entries({ ...listed, [`@social-apis/${id}`]: 'workspace:*' }).sort(([a], [b]) => a.localeCompare(b)),
    )
    return `${JSON.stringify(json, null, 2)}\n`
  })

// The server's list, and the web's (in the order of the menu: last).
edit('packages/networks/src/index.ts', (text) =>
  text
    .replace(/(\nexport const NETWORK_APIS: NetworkApi\[\] = \[[^\]]*)\]/, `$1, ${id}Api]`)
    .replace(/(\n\nexport const NETWORK_APIS)/, `\nimport { ${id}Api } from '@social-apis/${id}'$1`),
)
addDependency('packages/networks/package.json', 'dependencies')
addDependency('apps/web/package.json', 'devDependencies')
edit('apps/web/src/networks/index.ts', (text) =>
  text
    .replace(/(\nregisterNetworks\(\[[^\]]*)\]/, `$1, ${id}]`)
    .replace(/(\nimport \{ disabledNetworks)/, `\nimport { ${id} } from './${id}'$1`),
)
if (upcomingLine) edit(upcomingPath, (text) => text.replace(`${upcomingLine}\n`, ''))

// Its service in docker-compose.yml, after the others, with its own credential for the bus
// (created by `bun run nats:setup`).
edit('docker-compose.yml', (text) =>
  text
    .replace(
      /\n(volumes:\n)/,
      `\n  ${id}:\n    <<: *service\n    command: ['bun', 'run', 'packages/${id}/src/server.ts']\n    secrets:\n      - db_password\n      - source: nats_${id}\n        target: nats_nkey\n\n$1`,
    )
    .replace(/\n*$/, `\n  nats_${id}:\n    file: \${HOME}/.local/share/social-apis/nats/${id}.nk\n`),
)

// With an account: its cookies (to fill in) and the extension's permission to read them.
if (account) {
  edit('packages/accounts/src/networks.ts', (text) =>
    text.replace(
      /\n\} satisfies Record<string, AccountNetworkConfig>/,
      `\n  ${id}: {\n    name: '${name}',\n    domain: '${account}',\n    // The cookies of its session (look at them in the browser, logged in) and how to tell it's valid.\n    sessionCookies: [],\n    userIdCookie: { name: '' },\n    check: async () => null,\n  },\n} satisfies Record<string, AccountNetworkConfig>`,
    ),
  )
  edit('apps/extension/manifest.json', (text) => {
    const manifest: unknown = JSON.parse(text)
    if (!isRecord(manifest) || !Array.isArray(manifest.host_permissions)) return fail('The extension manifest has no host_permissions')
    manifest.host_permissions.push(`*://*.${account}/*`)
    return `${JSON.stringify(manifest, null, 2)}\n`
  })
}

for (const path of created) console.log(`  + ${path}`)

const run = (cmd: string[]) => {
  const done = Bun.spawnSync(cmd, { cwd: ROOT, stdout: 'inherit', stderr: 'inherit' })
  if (done.exitCode !== 0) fail(`Falló: ${cmd.join(' ')}`)
}
run(['bun', 'install'])
run([
  'bun',
  'x',
  'prettier',
  '--write',
  '--log-level',
  'warn',
  `packages/${id}`,
  `apps/web/src/networks/${id}`,
  'packages/networks',
  'apps/web/package.json',
  'apps/web/src/networks/index.ts',
  upcomingPath,
  ...(account ? ['packages/accounts/src/networks.ts', 'apps/extension/manifest.json'] : []),
])

const icon = `apps/web/public/networks/${id}.png`
console.log(`
✓ ${name} añadida (red de tipo ${type}, servicio en el puerto ${port}).

Falta:
${existsSync(at(icon)) ? '' : `  - Su icono en ${icon} (128×128, de su propia web): sin él falla el test del registro.\n`}  - Sus peticiones reales en packages/${id}/src/fetch.ts y sus respuestas en types.ts y map.ts.
  - Sus pestañas del perfil y lo que enseñan sus posts en apps/web/src/networks/${id}/pages.ts.
  - Su README (packages/${id}/README.md): endpoints, límites y de dónde sale cada dato.
  - Los tests de cada fichero que aún no tiene (bun run tests:check dice cuáles).
  - Los tests de cada fichero que aún no tiene (bun run tests:check dice cuáles).${
    account ? `\n  - Su sesión en packages/accounts/src/networks.ts: sessionCookies, userIdCookie y check.` : ''
  }

Luego: bun run typecheck && bun test, bun run nats:setup (su credencial del bus) y docker compose up -d --build
`)
