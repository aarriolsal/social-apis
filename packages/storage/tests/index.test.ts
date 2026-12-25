import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readCredentials, sha256Of, storageFailure } from '../src'

const tmp = mkdtempSync(join(tmpdir(), 'storage-'))
afterAll(() => rmSync(tmp, { recursive: true, force: true }))

describe('credentials file', () => {
  test('id and secret, one per line', () => {
    writeFileSync(join(tmp, 'ok.s3'), `GK${'a'.repeat(24)}\n${'b'.repeat(64)}\n`)
    expect(readCredentials(join(tmp, 'ok.s3'))).toEqual({ accessKeyId: `GK${'a'.repeat(24)}`, secretAccessKey: 'b'.repeat(64) })
  })

  test('anything else is refused, never showing what it has', () => {
    for (const [name, content] of [
      ['short', 'GKx\nsecret'],
      ['one-line', `GK${'a'.repeat(24)}`],
      ['extra', `GK${'a'.repeat(24)}\n${'b'.repeat(64)}\nmore`],
      ['spaces', `GK ${'a'.repeat(24)}\n${'b'.repeat(64)}`],
    ]) {
      writeFileSync(join(tmp, name), content)
      expect(() => readCredentials(join(tmp, name))).toThrow(/is not an S3 key file/)
      try {
        readCredentials(join(tmp, name))
      } catch (error) {
        expect(String(error)).not.toContain('b'.repeat(16))
      }
    }
  })
})

test('a failure says what failed and its code, plainly', () => {
  const bunError = Object.assign(new Error('an unexpected error has occurred'), { code: 'ConnectionRefused' })
  expect(storageFailure('uploading x', bunError).message).toBe(
    'Storage: uploading x failed (ConnectionRefused): an unexpected error has occurred',
  )
  expect(storageFailure('listing', 'boom').message).toBe('Storage: listing failed: boom')
})

test('sha256 of a stream', async () => {
  const result = await sha256Of(new Blob(['hello']).stream())
  expect(result).toEqual({ bytes: 5, sha256: '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824' })
})
