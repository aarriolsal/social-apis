import { useEffect, useState } from 'react'
import { apiGet, ApiError, type ApiState } from './api'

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
    }
  | { unavailable: string }
  | null

// Builds a source with the answer's type checked against `read`.
export const source = <D, T>(path: string, read: (data: D) => T, options: { note?: string; emptyOn404?: T } = {}): Source<T> => ({
  path,
  read: read as (data: unknown) => T,
  ...options,
})

export type SourceState<T> = ApiState<T> | { status: 'unavailable'; reason: string }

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
      apiGet<unknown>(path, controller.signal)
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
    if (state.status === 'success') return { status: 'success', data: item.read(state.data) }
    if (state.status === 'error' && state.error.status === 404 && item.emptyOn404 !== undefined)
      return { status: 'success', data: item.emptyOn404 }
    return state as ApiState<T>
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
