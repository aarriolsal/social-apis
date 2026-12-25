// The real dump: pg_dump (custom format, what pg_restore reads) piped straight into age, so
// the copy is never on disk unencrypted. Only the public key (the recipient) is here: nobody
// on this server can read a copy, which is the point.

import { readFileSync } from 'node:fs'

// An age public key: the classic one (X25519, age1…) or the post-quantum hybrid that age 1.4
// makes by default (ML-KEM + X25519, age1pq1…, much longer).
export const RECIPIENT = /^age1(?:[02-9ac-hj-np-z]{58}|pq1[02-9ac-hj-np-z]{1000,3000})$/

export const readRecipient = (path: string) => {
  const recipient = readFileSync(path, 'utf8').trim()
  if (!RECIPIENT.test(recipient)) throw new Error(`${path} is not an age public key (age1…)`)
  return recipient
}

// The database to dump: libpq's own variables, the password from its secret file.
export const databaseEnv = () => {
  const file = process.env.DATABASE_PASSWORD_FILE
  return {
    PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
    PGHOST: process.env.PGHOST ?? 'db',
    PGPORT: process.env.PGPORT ?? '5432',
    PGUSER: process.env.PGUSER ?? 'social_apis',
    PGDATABASE: process.env.PGDATABASE ?? 'social_apis',
    PGCONNECT_TIMEOUT: '10',
    ...(file ? { PGPASSWORD: readFileSync(file, 'utf8').trim() } : {}),
  }
}

const failure = async (what: string, code: number, stderr: ReadableStream<Uint8Array>) => {
  const text = (await new Response(stderr).text()).trim().split('\n').slice(-3).join(' ').slice(0, 300)
  return new Error(`${what} failed (${code})${text ? `: ${text}` : ''}`)
}

const pipeInto = async (source: Bun.Subprocess<'ignore', 'pipe', 'pipe'>, sourceName: string, recipient: string, out: string) => {
  const age = Bun.spawn(['age', '--encrypt', '--recipient', recipient, '--output', out], { stdin: source.stdout, stderr: 'pipe' })
  const [sourceCode, ageCode] = await Promise.all([source.exited, age.exited])
  if (sourceCode !== 0) throw await failure(sourceName, sourceCode, source.stderr)
  if (ageCode !== 0) throw await failure('age', ageCode, age.stderr)
}

export const encryptedDump = (recipient: string) => async (out: string) => {
  const dump = Bun.spawn(['pg_dump', '--format=custom', '--compress=9'], {
    env: databaseEnv(),
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  })
  await pipeInto(dump, 'pg_dump', recipient, out)
}

// An existing file, encrypted (the old unencrypted copies, once).
export const encryptFile = async (recipient: string, input: string, out: string) => {
  const cat = Bun.spawn(['cat', input], { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' })
  await pipeInto(cat, 'reading the copy', recipient, out)
}

// Whether the database answers (for the heartbeat).
export const databaseReady = async () => {
  const check = Bun.spawn(['pg_isready', '--quiet', '--timeout=3'], { env: databaseEnv(), stdout: 'ignore', stderr: 'ignore' })
  return (await check.exited) === 0
}
