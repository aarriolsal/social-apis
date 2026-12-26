import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStorage, readCredentials, sha256Of } from '../src'

const tmp = mkdtempSync(join(tmpdir(), 'storage-'))
afterAll(() => rmSync(tmp, { recursive: true, force: true }))

// Against a real Garage set up by scripts/garage-setup.ts (see the README, «Copias»): only
// with TEST_S3_ENDPOINT and TEST_S3_SECRETS_DIR.
const endpoint = process.env.TEST_S3_ENDPOINT
const secrets = process.env.TEST_S3_SECRETS_DIR
const bucketAs = (service: string, bucket = 'backups') =>
  openStorage({ endpoint: endpoint!, region: 'garage', bucket, ...readCredentials(join(secrets!, `${service}.s3`)) })

describe.skipIf(!endpoint || !secrets)('against Garage', () => {
  const key = `test-${Date.now()}.bin`

  test('an upload is checked whole, listed, read and removed', async () => {
    const storage = bucketAs('backup')
    expect(await storage.reachable()).toBe(true)
    const file = join(tmp, 'data.bin')
    const data = crypto.getRandomValues(new Uint8Array(3 * 1024 * 1024))
    writeFileSync(file, data)
    const uploaded = await storage.uploadVerified(key, file)
    expect(uploaded.bytes).toBe(data.byteLength)
    expect((await storage.list('test-')).map((item) => item.key)).toContain(key)
    expect((await sha256Of(storage.stream(key))).sha256).toBe(uploaded.sha256)
    await storage.remove(key)
    expect(await storage.exists(key)).toBe(false)
  })

  test('listing goes through every page', async () => {
    const storage = bucketAs('backup')
    const file = join(tmp, 'small.bin')
    writeFileSync(file, 'x')
    const keys = Array.from({ length: 3 }, (_, i) => `page-${Date.now()}-${i}`)
    for (const one of keys) await storage.uploadVerified(one, file)
    expect((await storage.list('page-')).length).toBeGreaterThanOrEqual(3)
    for (const one of keys) await storage.remove(one)
  })

  test('the gateway’s key reads, but can neither write nor delete', async () => {
    const backup = bucketAs('backup')
    const gateway = bucketAs('gateway')
    const file = join(tmp, 'mine.bin')
    writeFileSync(file, 'only the backup service writes')
    await backup.uploadVerified(key, file)
    expect(await gateway.reachable()).toBe(true)
    expect((await sha256Of(gateway.stream(key))).bytes).toBe(30)
    await expect(gateway.uploadVerified(`${key}.evil`, file)).rejects.toThrow(/Storage: uploading .* failed/)
    await expect(gateway.remove(key)).rejects.toThrow(/Storage: deleting .* failed/)
    await Bun.sleep(200)
    expect(await backup.exists(key)).toBe(true)
    await backup.remove(key)
  })

  test('the archive’s media: the gateway writes, reads a part and deletes; the backup service can’t touch them', async () => {
    const gateway = bucketAs('gateway', 'media')
    const file = join(tmp, 'photo.bin')
    const data = crypto.getRandomValues(new Uint8Array(200_000))
    writeFileSync(file, data)
    const mediaKey = `x/${Date.now()}`
    await gateway.uploadVerified(mediaKey, file)
    const part = new Uint8Array(await new Response(gateway.streamRange(mediaKey, 1000, 1999)).arrayBuffer())
    expect(Buffer.from(part).equals(Buffer.from(data.slice(1000, 2000)))).toBe(true)
    expect(await bucketAs('backup', 'media').reachable()).toBe(false)
    await gateway.remove(mediaKey)
    expect(await gateway.exists(mediaKey)).toBe(false)
  })

  test('a key that does not exist is refused', async () => {
    const stranger = openStorage({
      endpoint: endpoint!,
      region: 'garage',
      bucket: 'backups',
      accessKeyId: `GK${'0'.repeat(24)}`,
      secretAccessKey: '0'.repeat(64),
    })
    expect(await stranger.reachable()).toBe(false)
  })
})
