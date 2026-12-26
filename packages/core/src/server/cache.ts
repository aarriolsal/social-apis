// Small in-memory helpers every network client uses.

// Answers kept for `ttlMs` (at most `size` of them, the oldest dropped first). Callers asking
// for the same key while it loads share one request. Failures are not kept, nor answers
// `keep` rejects (e.g. a page that came without data): the next call loads again.
export const createCache = ({ ttlMs, size = 500 }: { ttlMs: number; size?: number }) => {
  const entries = new Map<string, { at: number; value: Promise<unknown> }>()

  const forget = (key: string, value: Promise<unknown>) => {
    if (entries.get(key)?.value === value) entries.delete(key)
  }

  return {
    get<T>(key: string, load: () => Promise<T>, { keep }: { keep?: (value: T) => boolean } = {}): Promise<T> {
      const hit = entries.get(key)
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a key holds what its own caller's load gave: the same T
      if (hit && Date.now() - hit.at < ttlMs) return hit.value as Promise<T>
      const value = load()
      entries.delete(key)
      entries.set(key, { at: Date.now(), value })
      value.then(
        (result) => {
          if (keep && !keep(result)) forget(key, value)
        },
        () => forget(key, value),
      )
      for (const oldest of entries.keys()) {
        if (entries.size <= size) break
        entries.delete(oldest)
      }
      return value
    },
    delete(key: string) {
      entries.delete(key)
    },
  }
}

// A value that expires after `ttlMs` (a guest token, a session, visitor cookies). Every
// caller shares the one being created; `get(true)` makes a new one (e.g. when the network
// rejected the current one). A failed creation is not kept.
export const renewable = <T>(create: () => Promise<T>, ttlMs: number) => {
  let current: { value: Promise<T>; at: number } | null = null
  return (renew = false): Promise<T> => {
    if (renew || !current || Date.now() - current.at > ttlMs) {
      const entry = { value: create(), at: Date.now() }
      current = entry
      entry.value.catch(() => {
        if (current === entry) current = null
      })
    }
    return current.value
  }
}
