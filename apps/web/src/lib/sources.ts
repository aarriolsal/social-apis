import { useEffect, useState } from 'react'
import { apiGet, ApiError, type ApiState } from './api'
import { errorMessage } from './errors'

// Where a list comes from: an endpoint of the API and how to read its answer. A network
// can also say it can't give the list (`unavailable`, with why), or that it doesn't know
// yet (null: waiting, e.g. to know whether there is an account).
export type Source<T> =
  | {
      path: string
      read: (data: unknown) => T
      // Shown under the results (e.g. where they come from when there's no account).
      note?: string
      // A 404 means «nothing found» (e.g. an exact @name that doesn't exist), not an error.
      emptyOn404?: T
      // The path of the page after the one answered (null: it was the last). See usePagedSources.
      next?: (data: unknown) => string | null
    }
  | { unavailable: string }
  | null

// What reads a path's answer, as the list of sources keeps it: each `read` says the type its
// path answers (our own API), and only ever gets that path's answer.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the reason is above: the answer is the one of the path the reader came with
const atPath = <D, R>(read: (data: D) => R) => read as (data: unknown) => R

// Builds a source with the answer's type checked against `read`.
export const source = <D, T>(
  path: string,
  read: (data: D) => T,
  options: { note?: string; emptyOn404?: T; next?: (data: D) => string | null } = {},
): Source<T> => ({
  path,
  read: atPath(read),
  ...options,
  next: options.next && atPath(options.next),
})

// A page answered also says the path of the next one (`next`), when its source pages.
export type SourceState<T> = ApiState<T> | { status: 'success'; data: T; next: string | null } | { status: 'unavailable'; reason: string }

// Loads every source at once and reports each one's state, in the same order.
export const useSources = <T>(sources: Source<T>[]): SourceState<T>[] => {
  const paths = sources.map((item) => (item && 'path' in item ? item.path : null))
  const key = paths.join('\n')
  const [results, setResults] = useState<{ key: string; data: Map<string, ApiState<unknown>> }>({ key: '', data: new Map() })

  useEffect(() => {
    const controller = new AbortController()
    // Results of earlier paths are ignored below (their key differs), so nothing to reset.
    const data = new Map<string, ApiState<unknown>>()
    for (const path of new Set(key.split('\n').filter(Boolean))) {
      void apiGet<unknown>(path, controller.signal)
        .then((body) => ({ status: 'success', data: body }) as const)
        .catch((error: unknown) => ({
          status: 'error' as const,
          error: error instanceof ApiError ? error : new ApiError(String(error), 0),
        }))
        .then((state) => {
          if (controller.signal.aborted) return
          data.set(path, state)
          setResults({ key, data: new Map(data) })
        })
    }
    return () => controller.abort()
  }, [key])

  return sources.map((item): SourceState<T> => {
    if (item === null) return { status: 'loading' }
    if (!('path' in item)) return { status: 'unavailable', reason: item.unavailable }
    const state = results.key === key ? results.data.get(item.path) : undefined
    if (!state) return { status: 'loading' }
    if (state.status === 'success') return { status: 'success', data: item.read(state.data), next: item.next?.(state.data) ?? null }
    if (state.status === 'error' && state.error.status === 404 && item.emptyOn404 !== undefined)
      return { status: 'success', data: item.emptyOn404 }
    return state
  })
}

export const isLoading = (state: SourceState<unknown>) => state.status === 'loading' || state.status === 'idle'

// One from each list in turn, so none buries the others (lists from different networks
// have no common order).
export const interleave = <T>(lists: T[][]) => {
  const out: T[] = []
  for (let index = 0; lists.some((list) => index < list.length); index++)
    for (const list of lists) if (index < list.length) out.push(list[index])
  return out
}

// What a «load more» needs (PagedFeed, LoadMore): whether there's more, and how to ask it.
export type MoreControl = { hasMore: boolean; loading?: boolean; error?: string | null; onLoad: () => void }

// Several sources page after page (those with `next`): the first pages as useSources, then
// `loadMore` asks every source that goes on for its next page at once. `lists`: each
// source's items so far, in order (for interleave); a list only grows, so what is on screen
// stays where it is.
export const usePagedSources = <T>(sources: Source<T[]>[]) => {
  const states = useSources(sources)
  const key = sources.map((item) => (item && 'path' in item ? item.path : '')).join('\n')
  // The pages after the first of each source (by index), and the path of the next one.
  const [later, setLater] = useState<{ key: string; pages: Record<number, { items: T[]; next: string | null }> }>({ key: '', pages: {} })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pages = later.key === key ? later.pages : {}

  const firstNext = (index: number) => {
    const state = states[index]
    return state.status === 'success' && 'next' in state ? state.next : null
  }
  const nexts = sources.map((_, index) => (index in pages ? pages[index].next : firstNext(index)))

  const loadMore = async () => {
    setLoading(true)
    setError(null)
    try {
      const answers = await Promise.all(
        nexts.map(async (path, index) => {
          const item = sources[index]
          if (!path || !item || !('path' in item)) return null
          const data = await apiGet<unknown>(path)
          return { index, items: item.read(data), next: item.next?.(data) ?? null }
        }),
      )
      setLater((previous) => {
        const known = previous.key === key ? { ...previous.pages } : {}
        for (const answer of answers) {
          if (!answer) continue
          known[answer.index] = { items: [...(known[answer.index]?.items ?? []), ...answer.items], next: answer.next }
        }
        return { key, pages: known }
      })
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setLoading(false)
    }
  }

  const lists = states.map((state, index) => (state.status === 'success' ? [...state.data, ...(pages[index]?.items ?? [])] : []))
  const hasMore = nexts.some(Boolean)
  const more: MoreControl = { hasMore, loading, error, onLoad: () => void loadMore() }
  return { states, lists, hasMore, loading, error, loadMore, more }
}

// Lists that grow page after page (usePagedSources), mixed one of each in turn without moving
// what is already shown: until `settled` (every first page in) all of them interleaved; then
// what each page brings, interleaved among itself, goes below. Interleaving the whole lists
// again would slip the new items between those above, where the reader already is.
export const useGrowingInterleave = <T extends { id: string; network: string }>(lists: T[][], settled: boolean) => {
  // `fixed`: the order was made with every first page in; from then on it only grows below.
  const [shown, setShown] = useState<{ order: string[]; fixed: boolean }>({ order: [], fixed: false })
  const keyOf = (entry: T) => `${entry.network}:${entry.id}`
  const all = uniqueEntries(interleave(lists))
  const byKey = new Map(all.map((entry) => [keyOf(entry), entry]))
  const known = new Set(shown.order)
  const fresh = uniqueEntries(interleave(lists.map((list) => list.filter((entry) => !known.has(keyOf(entry))))))
  const order = !shown.fixed
    ? all.map(keyOf)
    : fresh.length
      ? [...shown.order.filter((key) => byKey.has(key)), ...fresh.map(keyOf)]
      : shown.order
  const fixed = shown.fixed || settled
  // Adjusting state while rendering (React renders again at once, before painting).
  if (fixed !== shown.fixed || order.length !== shown.order.length || order.some((key, index) => key !== shown.order[index]))
    setShown({ order, fixed })
  return order.flatMap((key) => byKey.get(key) ?? [])
}

// What is going on with each network's sources (a network may have several): which are still
// loading their first page, which failed (with the first error) and which can't give the list.
export const summarizeStates = <N>(groups: { network: N; states: SourceState<unknown>[] }[]) => ({
  loading: groups.filter(({ states }) => states.some(isLoading)).map(({ network }) => network),
  failed: groups.flatMap(({ network, states }) => {
    const error = states.find((state) => state.status === 'error')
    return error && error.status === 'error' ? [{ network, message: error.error.message }] : []
  }),
  unavailable: groups.flatMap(({ network, states }) => {
    const reason = states.find((state) => state.status === 'unavailable')
    return reason && reason.status === 'unavailable' ? [{ network, reason: reason.reason }] : []
  }),
})

// The paths a list asked (for JsonLinks).
export const sourcePaths = (sources: Source<unknown>[]) => sources.flatMap((item) => (item && 'path' in item ? [item.path] : []))

// The same post from two sources (two topics, two pages) only once: the first.
export const uniqueEntries = <T extends { id: string; network: string }>(entries: T[]) => {
  const seen = new Set<string>()
  return entries.filter((entry) => {
    const key = `${entry.network}:${entry.id}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
