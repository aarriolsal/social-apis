// Every test, the integration ones included: PostgreSQL, NATS and Garage in throwaway
// containers (ports apart from production's), with their own credentials in a temporary
// folder that is never printed and is removed at the end, like the containers. Fails if any
// test is skipped: here none may be.
//
//   bun run test:integration
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dir, '..')
const PORTS = { db: 5433, nats: 4223, s3: 3910 }
const NAMES = { db: 'social-apis-it-db', nats: 'social-apis-it-nats', garage: 'social-apis-it-garage' }
const IMAGES = { db: 'postgres:18-alpine', nats: 'nats:2.12-alpine', garage: 'dxflrs/garage:v2.6.0' }

const run = (cmd: string[], env: Record<string, string> = {}) => {
  const done = Bun.spawnSync(cmd, { cwd: ROOT, env: { ...process.env, ...env }, stdout: 'pipe', stderr: 'pipe' })
  return { ok: done.exitCode === 0, out: done.stdout.toString(), err: done.stderr.toString() }
}

// What failed, never what was asked (some commands carry secrets in their input).
const must = (what: string, cmd: string[], env: Record<string, string> = {}) => {
  const done = run(cmd, env)
  if (!done.ok) throw new Error(`${what}: ${done.err.trim().split('\n').slice(-3).join(' | ')}`)
  return done.out
}

const waitFor = async (what: string, ready: () => boolean | Promise<boolean>, seconds = 60) => {
  for (let i = 0; i < seconds * 2; i++) {
    if (await ready()) return
    await Bun.sleep(500)
  }
  throw new Error(`${what} did not start in ${seconds} s`)
}

const listening = (port: number) =>
  Bun.connect({ hostname: '127.0.0.1', port, socket: { data: () => {} } }).then(
    (socket) => {
      socket.end()
      return true
    },
    () => false,
  )

const removeContainers = () => {
  for (const name of Object.values(NAMES)) run(['docker', 'rm', '-f', name])
}

const startDatabase = async (dir: string) => {
  const password = join(dir, 'db-password')
  writeFileSync(password, Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url'), { mode: 0o600 })
  must('PostgreSQL', [
    'docker',
    'run',
    '-d',
    '--name',
    NAMES.db,
    '-p',
    `127.0.0.1:${PORTS.db}:5432`,
    '--tmpfs',
    '/var/lib/postgresql',
    '-e',
    'POSTGRES_USER=social_apis',
    '-e',
    'POSTGRES_DB=social_apis',
    '-e',
    'POSTGRES_PASSWORD_FILE=/run/db-password',
    '-v',
    `${password}:/run/db-password:ro`,
    IMAGES.db,
  ])
  const psql = ['docker', 'exec', '-i', NAMES.db, 'psql', '-U', 'social_apis', '-d', 'postgres']
  await waitFor('PostgreSQL', () => run([...psql, '-c', 'SELECT 1']).ok && listening(PORTS.db))
  must('the test database', [...psql, '-c', 'CREATE DATABASE social_apis_test'])
  must('db:setup', ['bun', 'run', 'scripts/db-setup.ts'], { DB_SECRETS_DIR: join(dir, 'db'), DB_EXEC: psql.join(' ') })
}

const startNats = async (dir: string) => {
  const secrets = join(dir, 'nats')
  must('nats:setup', ['bun', 'run', 'scripts/nats-setup.ts'], { NATS_SECRETS_DIR: secrets })
  must('NATS', [
    'docker',
    'run',
    '-d',
    '--name',
    NAMES.nats,
    '-p',
    `127.0.0.1:${PORTS.nats}:4222`,
    '--tmpfs',
    '/data',
    '-v',
    `${join(secrets, 'nats.conf')}:/etc/nats/nats.conf:ro`,
    IMAGES.nats,
    '-c',
    '/etc/nats/nats.conf',
  ])
  await waitFor('NATS', () => listening(PORTS.nats))
}

const startGarage = async (dir: string) => {
  const secrets = join(dir, 'garage')
  const env = { GARAGE_SECRETS_DIR: secrets }
  must('garage:setup (its secret)', ['bun', 'run', 'scripts/garage-setup.ts'], env)
  must('Garage', [
    'docker',
    'run',
    '-d',
    '--name',
    NAMES.garage,
    '-p',
    `127.0.0.1:${PORTS.s3}:3900`,
    '-v',
    `${join(ROOT, 'infra/garage/garage.toml')}:/etc/garage.toml:ro`,
    '-v',
    `${join(secrets, 'rpc-secret')}:/run/secrets/garage_rpc_secret:ro`,
    IMAGES.garage,
  ])
  await waitFor('Garage', () => run(['docker', 'exec', NAMES.garage, '/garage', 'status']).ok)
  must('garage:setup', ['bun', 'run', 'scripts/garage-setup.ts'], { ...env, GARAGE_EXEC: `docker exec ${NAMES.garage}` })
}

// The test environment: which test server and which credential file for each.
// The share of functions and lines every test reaches, from bun's report, against the least
// in scripts/coverage.json. That least only goes up: raise it when tests are added.
export const totalCoverage = (report: string) => {
  const found = /^All files\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)/m.exec(report)
  return found ? { functions: Number(found[1]), lines: Number(found[2]) } : null
}

const checkCoverage = (report: string) => {
  const least: { functions: number; lines: number } = JSON.parse(readFileSync(join(import.meta.dir, 'coverage.json'), 'utf8'))
  const total = totalCoverage(report)
  if (!total) {
    console.error('No coverage in the report of bun test')
    return 1
  }
  const below = (['functions', 'lines'] as const).filter((kind) => total[kind] < least[kind])
  if (below.length) {
    console.error(
      `Coverage below the least (scripts/coverage.json): ${below.map((kind) => `${kind} ${total[kind]} % < ${least[kind]} %`).join(', ')}`,
    )
    return 1
  }
  console.log(`✓ Coverage: ${total.functions} % of functions, ${total.lines} % of lines (least ${least.functions} % and ${least.lines} %)`)
  return 0
}

const testEnv = (dir: string) => {
  const db = (user: string, database: string) => `postgres://${user}@127.0.0.1:${PORTS.db}/${database}`
  return {
    TEST_DATABASE_URL: db('social_apis', 'social_apis_test'),
    DATABASE_PASSWORD_FILE: join(dir, 'db-password'),
    TEST_USERS_DATABASE_URL: db('social_apis_users', 'social_apis_users_test'),
    TEST_USERS_DATABASE_PASSWORD_FILE: join(dir, 'db', 'users-password'),
    TEST_AUTH_DATABASE_URL: db('social_apis_auth', 'social_apis_auth_test'),
    TEST_AUTH_DATABASE_PASSWORD_FILE: join(dir, 'db', 'auth-password'),
    TEST_NATS_URL: `nats://127.0.0.1:${PORTS.nats}`,
    TEST_NATS_SECRETS_DIR: join(dir, 'nats'),
    TEST_S3_ENDPOINT: `http://127.0.0.1:${PORTS.s3}`,
    TEST_S3_SECRETS_DIR: join(dir, 'garage'),
  }
}

const main = async () => {
  const dir = mkdtempSync(join(tmpdir(), 'social-apis-it-'))
  removeContainers()
  try {
    console.log('Starting PostgreSQL, NATS and Garage for the tests…')
    await Promise.all([startDatabase(dir), startNats(dir), startGarage(dir)])
    const tests = Bun.spawn(['bun', 'test', '--coverage'], {
      cwd: ROOT,
      env: { ...process.env, ...testEnv(dir) },
      stdout: 'inherit',
      stderr: 'pipe',
    })
    // bun test reports on stderr: shown as it comes, and read for the skipped ones.
    let report = ''
    for await (const chunk of tests.stderr) {
      process.stderr.write(chunk)
      report += new TextDecoder().decode(chunk)
    }
    const code = await tests.exited
    const skipped = Number(/^\s*(\d+) skip$/m.exec(report)?.[1] ?? 0)
    if (code !== 0) return code
    if (skipped > 0) {
      console.error(`${skipped} tests were skipped: with every test server up, none should be.`)
      return 1
    }
    return checkCoverage(report)
  } finally {
    removeContainers()
    rmSync(dir, { recursive: true, force: true })
  }
}

if (import.meta.main) process.exit(await main())
