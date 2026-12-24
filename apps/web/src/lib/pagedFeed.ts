import { useEffect, useState } from 'react'
import type { FeedEntry, FeedPage, FeedSource } from './feed'

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'done'; entries: FeedEntry[]; next?: FeedPage['next']; loadingMore: boolean; moreError: string | null }

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

// Without repeats (a page may overlap the previous one).
const join = (current: FeedEntry[], added: FeedEntry[]) => {
  const known = new Set(current.map((entry) => entry.id))
  return [...current, ...added.filter((entry) => !known.has(entry.id) && known.add(entry.id))]
}

// The posts of a source (a profile's tab, more of an author…), page after page: what is out
// of order (`extra`, a pinned post) goes first. `key` says when it is another source (it
// starts over); null, nothing yet (e.g. waiting to know if there's an account).
export const usePagedFeed = (key: string | null, load: FeedSource | null) => {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [shown, setShown] = useState(key)
  // Another source: start over (during render, as React recommends for derived resets).
  if (shown !== key) {
    setShown(key)
    setState({ status: 'loading' })
  }

  useEffect(() => {
    if (key === null || !load) return
    const controller = new AbortController()
    load(controller.signal)
      .then((page) =>
        setState({ status: 'done', entries: join(page.extra ?? [], page.entries), next: page.next, loadingMore: false, moreError: null }),
      )
      .catch((error: unknown) => !controller.signal.aborted && setState({ status: 'error', message: message(error) }))
    return () => controller.abort()
    // `load` is the source named by `key`: a new function for the same key changes nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const loadMore = async () => {
    if (state.status !== 'done' || !state.next || state.loadingMore) return
    const next = state.next
    setState({ ...state, loadingMore: true, moreError: null })
    try {
      const page = await next(new AbortController().signal)
      setState((current) =>
        current.status !== 'done'
          ? current
          : {
              status: 'done',
              entries: join(current.entries, [...(page.extra ?? []), ...page.entries]),
              // A network that keeps answering with a cursor: stop when a page brings nothing.
              next: page.entries.length || page.extra?.length ? page.next : undefined,
              loadingMore: false,
              moreError: null,
            },
      )
    } catch (error) {
      setState((current) => (current.status === 'done' ? { ...current, loadingMore: false, moreError: message(error) } : current))
    }
  }

  return {
    state,
    more: {
      hasMore: state.status === 'done' && Boolean(state.next),
      loading: state.status === 'done' && state.loadingMore,
      error: state.status === 'done' ? state.moreError : null,
      onLoad: () => void loadMore(),
    },
  }
}
