// Heavy files (the database's copies…) in an S3-compatible store: Garage in docker-compose.yml.
// Each service has its own key, limited to its buckets and to what it needs there (the gateway
// only reads the copies), in a secret file (S3_CREDENTIALS_FILE). Bun's own S3 client: no
// dependency.

import { readFileSync } from 'node:fs'
import { S3Client } from 'bun'
import { storageConfig } from './config'
import { errorMessage } from '@social-apis/runtime'

export type Credentials = { accessKeyId: string; secretAccessKey: string }
export type StorageConfig = Credentials & { endpoint: string; region: string; bucket: string }
export type StoredObject = { key: string; bytes: number; modified: string }

// The key's file: its id on the first line, its secret on the second.
export const readCredentials = (path: string): Credentials => {
  const [accessKeyId = '', secretAccessKey = '', ...rest] = readFileSync(path, 'utf8').trim().split('\n')
  const valid = (value: string) => /^[\x21-\x7e]{16,128}$/.test(value)
  // Never what's in it: only that it isn't right.
  if (!valid(accessKeyId) || !valid(secretAccessKey) || rest.length) throw new Error(`${path} is not an S3 key file (id, secret)`)
  return { accessKeyId, secretAccessKey }
}

export class StorageError extends Error {}

// What failed, said plainly: Bun's own errors can be just «an unexpected error has occurred»,
// with the useful part in their code (ConnectionRefused, AccessDenied…).
export const storageFailure = (what: string, error: unknown) => {
  if (error instanceof StorageError) return error
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined
  const detail = errorMessage(error)
  return new StorageError(`Storage: ${what} failed${typeof code === 'string' && code ? ` (${code})` : ''}: ${detail}`)
}

const sha256Of = async (stream: ReadableStream<Uint8Array>) => {
  const hasher = new Bun.CryptoHasher('sha256')
  let bytes = 0
  for await (const chunk of stream) {
    hasher.update(chunk)
    bytes += chunk.byteLength
  }
  return { sha256: hasher.digest('hex'), bytes }
}

export const openStorage = (config: StorageConfig) => {
  const client = new S3Client({ ...config, virtualHostedStyle: false })

  const list = async (prefix = ''): Promise<StoredObject[]> => {
    const found: StoredObject[] = []
    let continuationToken: string | undefined
    do {
      const page = await client.list({ prefix, maxKeys: 1000, continuationToken }).catch((error: unknown) => {
        throw storageFailure('listing', error)
      })
      for (const item of page.contents ?? []) {
        found.push({ key: item.key, bytes: item.size ?? 0, modified: item.lastModified ?? new Date(0).toISOString() })
      }
      continuationToken = page.isTruncated ? page.nextContinuationToken : undefined
    } while (continuationToken)
    return found
  }

  return {
    bucket: config.bucket,
    list,
    stat: (key: string) =>
      client
        .file(key)
        .stat()
        .catch((error: unknown) => {
          throw storageFailure(`reading ${key}`, error)
        }),
    exists: (key: string) =>
      client
        .file(key)
        .exists()
        .catch((error: unknown) => {
          throw storageFailure(`looking for ${key}`, error)
        }),
    stream: (key: string) => client.file(key).stream(),
    // Bytes `start` to `end` (both included): a part of a video, for the browser to seek.
    streamRange: (key: string, start: number, end: number) =>
      client
        .file(key)
        .slice(start, end + 1)
        .stream(),
    remove: (key: string) =>
      client
        .file(key)
        .delete()
        .catch((error: unknown) => {
          throw storageFailure(`deleting ${key}`, error)
        }),
    // Whether it answers and this key may read the bucket.
    reachable: () =>
      client
        .list({ maxKeys: 1 })
        .then(() => true)
        .catch(() => false),
    // Uploads a local file and checks it arrived whole: same size, and read back, the same
    // SHA-256. If not, it's removed and this fails: a copy is never half there.
    uploadVerified: async (key: string, path: string) => {
      const local = await sha256Of(Bun.file(path).stream())
      try {
        await client.file(key).write(Bun.file(path))
        const stored = await client.file(key).stat()
        const back = stored.size === local.bytes ? await sha256Of(client.file(key).stream()) : null
        if (!back || back.sha256 !== local.sha256) {
          await client
            .file(key)
            .delete()
            .catch(() => {})
          throw new StorageError(`${key} did not arrive whole (${stored.size} of ${local.bytes} bytes)`)
        }
        return local
      } catch (error) {
        throw storageFailure(`uploading ${key}`, error)
      }
    },
  }
}

export type Storage = ReturnType<typeof openStorage>

// A bucket with this process's key, from S3_ENDPOINT, S3_REGION and S3_CREDENTIALS_FILE; null
// without them (no storage: development, tests).
export const storageFromEnv = (bucket: string): Storage | null => {
  const { endpoint, credentialsFile, region } = storageConfig()
  if (!endpoint || !credentialsFile) return null
  return openStorage({ endpoint, region, bucket, ...readCredentials(credentialsFile) })
}

export { sha256Of }
