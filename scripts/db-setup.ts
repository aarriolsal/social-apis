// Gives each service that owns data its own PostgreSQL database and user (docker-compose.yml's
// `db`): social_apis_<service>, which can only reach its database, not the main one nor the
// others'. Each password is a file readable only by its owner, and goes to PostgreSQL on
// psql's input (never as an argument). Safe to run again. It never prints a password.
//
//   bun run db:setup            # the databases of the services, and their test ones (_test)
//
// DB_SECRETS_DIR (default ~/.local/share/social-apis/db) and DB_EXEC (how to run psql as the
// administrator; default `docker compose exec -T db psql -U social_apis -d postgres`) change
// where, for a test server.

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

// The services with a database of their own (auth joins with the login).
export const DATABASE_SERVICES = ['users'] as const
// The main database (the gateway's): nobody else may connect to it.
const MAIN = ['social_apis', 'social_apis_test']

const dir = process.env.DB_SECRETS_DIR ?? join(homedir(), '.local/share/social-apis/db')
const exec = (process.env.DB_EXEC ?? 'docker compose exec -T db psql -U social_apis -d postgres').split(' ')

const psql = (input: string) => {
  const done = Bun.spawnSync([...exec, '-v', 'ON_ERROR_STOP=1', '-tA', '-q'], {
    stdin: new TextEncoder().encode(input),
    stdout: 'pipe',
    stderr: 'pipe',
  })
  // Never the input (it has a password): only what psql said went wrong.
  if (done.exitCode !== 0) throw new Error(`psql failed: ${done.stderr.toString().trim().split('\n').slice(-1)[0]}`)
  return done.stdout.toString().trim()
}

const passwordFile = (service: string) => {
  const path = join(dir, `${service}-password`)
  if (!existsSync(path)) {
    writeFileSync(path, `${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')}\n`, { mode: 0o600 })
    console.log(`  + ${service}-password`)
  }
  chmodSync(path, 0o600)
  return readFileSync(path, 'utf8').trim()
}

const literal = (value: string) => `'${value.replaceAll("'", "''")}'`

mkdirSync(dir, { recursive: true, mode: 0o700 })
chmodSync(dir, 0o700)

const existing = new Set(psql('SELECT datname FROM pg_database;').split('\n'))
for (const main of MAIN.filter((name) => existing.has(name))) psql(`REVOKE CONNECT ON DATABASE ${main} FROM PUBLIC;`)

for (const service of DATABASE_SERVICES) {
  const role = `social_apis_${service}`
  const password = passwordFile(service)
  // Only able to log in: no superuser, no making databases or roles, nothing inherited.
  psql(`DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = ${literal(role)}) THEN CREATE ROLE ${role} LOGIN; END IF;
  END $$;
  ALTER ROLE ${role} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION PASSWORD ${literal(password)};`)
  for (const database of [role, `${role}_test`]) {
    if (!existing.has(database)) {
      psql(`CREATE DATABASE ${database} OWNER ${role};`)
      console.log(`  + ${database}`)
    }
    psql(`REVOKE CONNECT, TEMPORARY ON DATABASE ${database} FROM PUBLIC; GRANT CONNECT ON DATABASE ${database} TO ${role};`)
  }
  console.log(`  = ${role}: ${role}, ${role}_test`)
}
console.log(`Databases ready; passwords in ${dir}`)
