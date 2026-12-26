// Serving a copy of the archive (/api/media): the part the browser asks for, and a stream that
// fails before the answer starts.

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
