// Serving a copy of the archive (/api/media): the part the browser asks for, and a stream that
// fails before the answer starts.
import { savedMediaCopy, type Database } from '@social-apis/db'
import type { Storage } from '@social-apis/storage'

// A part of a file the browser asks for (`Range: bytes=a-b`, one range), or null for all of it.
export const byteRange = (header: string | undefined, size: number) => {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '')
  if (!match || (!match[1] && !match[2]) || size <= 0) return null
  let start: number
  let end: number
  if (!match[1]) {
    start = Math.max(0, size - Number(match[2]))
    end = size - 1
  } else {
    start = Number(match[1])
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  }
  return start <= end && start < size ? { start, end } : 'unsatisfiable'
}

// A file's stream, once its first bytes came: if the storage doesn't answer it fails here (a
// clean 503) and not halfway through the answer.
export const startedStream = async (stream: ReadableStream<Uint8Array>) => {
  const reader = stream.getReader()
  const first = await reader.read()
  return new ReadableStream<Uint8Array>({
    start(controller) {
      if (first.done) controller.close()
      else controller.enqueue(first.value)
    },
    async pull(controller) {
      const next = await reader.read()
      if (next.done) controller.close()
      else controller.enqueue(next.value)
    },
    cancel: (reason) => reader.cancel(reason),
  })
}

// The copy of an address (by its hash; null: none), a part of it if the browser asks for one.
export const serveCopy = async (
  storage: Pick<Storage, 'stream' | 'streamRange'>,
  db: Database,
  hash: string,
  range: string | undefined,
): Promise<Response | null> => {
  const copy = await savedMediaCopy(db, hash)
  if (!copy?.key) return null
  const headers = new Headers({
    'content-type': copy.contentType ?? 'application/octet-stream',
    'cache-control': 'private, max-age=86400',
    'accept-ranges': 'bytes',
  })
  const part = byteRange(range, copy.bytes)
  if (part === 'unsatisfiable') return new Response(null, { status: 416, headers: { 'content-range': `bytes */${copy.bytes}` } })
  if (part) {
    headers.set('content-range', `bytes ${part.start}-${part.end}/${copy.bytes}`)
    headers.set('content-length', String(part.end - part.start + 1))
    return new Response(await startedStream(storage.streamRange(copy.key, part.start, part.end)), { status: 206, headers })
  }
  headers.set('content-length', String(copy.bytes))
  return new Response(await startedStream(storage.stream(copy.key)), { headers })
}
