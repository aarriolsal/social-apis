// Sets up Garage (docker-compose.yml): its RPC secret, its single node, the buckets and one
// key per service with only what it needs (each in a secret file readable only by its owner).
// Safe to run again: only what's missing is made. It never prints a secret.
//
//   bun run garage:setup      # before starting it (the secret), and again once it runs
//
// GARAGE_SECRETS_DIR (default ~/.local/share/social-apis/garage) and GARAGE_EXEC (how to run
// its command line; default `docker compose exec -T garage`) change where, for a test one.

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { BUCKETS, STORAGE_ACCESS } from '@social-apis/storage/access'

const dir = process.env.GARAGE_SECRETS_DIR ?? join(homedir(), '.local/share/social-apis/garage')
const exec = (process.env.GARAGE_EXEC ?? 'docker compose exec -T garage').split(' ')
// A weight for placing data: with one node, any size works (it's not a limit).
const CAPACITY = process.env.GARAGE_CAPACITY ?? '100G'

const secretFile = (name: string, make: () => string) => {
  const path = join(dir, name)
  if (!existsSync(path)) {
    writeFileSync(path, `${make()}\n`, { mode: 0o600 })
    console.log(`  + ${name}`)
  }
  chmodSync(path, 0o600)
  return path
}

const random = (bytes: number) => Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('hex')

// Runs Garage's command line; its output is returned, never printed (key commands return secrets).
const garage = (...args: string[]) => {
  const done = Bun.spawnSync([...exec, '/garage', ...args], { stdout: 'pipe', stderr: 'pipe' })
  return { ok: done.exitCode === 0, out: done.stdout.toString().trim(), err: done.stderr.toString().trim() }
}

mkdirSync(dir, { recursive: true, mode: 0o700 })
chmodSync(dir, 0o700)
secretFile('rpc-secret', () => random(32))

const status = garage('status')
if (!status.ok) {
  console.log('Garage is not running yet: start it (docker compose up -d garage) and run this again.')
  process.exit(0)
}

// Its node, given a role once (with one node there's nothing to balance).
const node = /^([0-9a-f]{16})\s/m.exec(status.out)?.[1]
if (!node) throw new Error('Could not read the node id from `garage status`')
if (status.out.includes('NO ROLE ASSIGNED')) {
  const layout = garage('layout', 'show')
  const version = Number(/Current cluster layout version:\s*(\d+)/.exec(layout.out)?.[1] ?? 0)
  for (const step of [
    ['layout', 'assign', '-z', 'dc1', '-c', CAPACITY, node],
    ['layout', 'apply', '--version', String(version + 1)],
  ]) {
    const done = garage(...step)
    if (!done.ok) throw new Error(`garage ${step.slice(0, 2).join(' ')} failed: ${done.err}`)
  }
  console.log(`  + node ${node} (layout ${version + 1})`)
}

for (const bucket of BUCKETS) {
  if (garage('bucket', 'info', bucket).ok) continue
  const done = garage('bucket', 'create', bucket)
  if (!done.ok) throw new Error(`Could not create the bucket ${bucket}: ${done.err}`)
  console.log(`  + bucket ${bucket}`)
}

for (const [service, buckets] of Object.entries(STORAGE_ACCESS)) {
  if (!garage('key', 'info', service).ok) {
    const done = garage('key', 'create', service)
    if (!done.ok) throw new Error(`Could not create the key of ${service}: ${done.err}`)
    console.log(`  + key ${service}`)
  }
  for (const [bucket, rights] of Object.entries(buckets)) {
    const flags = rights === 'read-write' ? ['--read', '--write'] : ['--read']
    // Exactly these: whatever else it had is taken away first.
    garage('bucket', 'deny', '--read', '--write', '--owner', bucket, '--key', service)
    const done = garage('bucket', 'allow', ...flags, bucket, '--key', service)
    if (!done.ok) throw new Error(`Could not give ${service} access to ${bucket}: ${done.err}`)
  }
  // Its file: written straight from Garage's answer, never shown.
  const id = garage('key', 'info', '--key-id', service).out
  const path = join(dir, `${service}.s3`)
  if (!existsSync(path) || readFileSync(path, 'utf8').split('\n')[0] !== id) {
    const secret = garage('key', 'info', '--secret-key', service).out
    if (!id || !secret) throw new Error(`Could not read the key of ${service}`)
    writeFileSync(path, `${id}\n${secret}\n`, { mode: 0o600 })
    console.log(`  + ${service}.s3`)
  }
  chmodSync(path, 0o600)
  console.log(
    `  = ${service}: ${Object.entries(buckets)
      .map(([bucket, rights]) => `${bucket} (${rights})`)
      .join(', ')}`,
  )
}
console.log(`Garage ready; secrets in ${dir}`)
