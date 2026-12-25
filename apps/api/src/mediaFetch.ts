// Fetching a photo or video from a network's media servers, and only from them (never any
// address: this is not a proxy). Redirects are followed by hand, each one checked like the
// first address. For /api/download and for the archive's copies (mediaArchive.ts).

import type { NetworkApi } from '@social-apis/core/server'

const MAX_REDIRECTS = 3
const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'

// Only https, no other port, and a host of the networks' media servers (or under one).
export const mediaUrlCheck = (hosts: string[]) => (raw: string) => {
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' && !url.port && hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))
      ? url
      : null
  } catch {
    return null
  }
}

// The hosts of every network's media, or of one.
export const mediaHostsOf = (apis: NetworkApi[]) => [...new Set(apis.flatMap((api) => api.mediaHosts))]

export type MediaFetch = { ok: true; response: Response } | { ok: false; status: number; error: string }

export const fetchMedia = async (start: URL, allowed: (raw: string) => URL | null, timeoutMs = 30_000): Promise<MediaFetch> => {
  let url = start
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetch(url, { redirect: 'manual', headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(timeoutMs) })
    const location = response.headers.get('location')
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel()
      const next = allowed(new URL(location, url).toString())
      if (!next) return { ok: false, status: 502, error: 'The file moved somewhere else' }
      url = next
      continue
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel()
      return { ok: false, status: response.status, error: `HTTP ${response.status}` }
    }
    return { ok: true, response }
  }
  return { ok: false, status: 502, error: 'Too many redirects' }
}
