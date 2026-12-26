import { useState } from 'react'
import { apiGet } from './api'
import { errorMessage } from './errors'

// The pages after a first one already loaded (`first`, null while it loads): `pathFor(cursor)`
// is the endpoint of the page after that cursor and `itemsOf` its items. Starts over when
// `first` changes.
export const useMorePages = <P extends { next_cursor: string | null }, T extends { id: string }>(
  first: P | null,
  pathFor: (cursor: string) => string,
  itemsOf: (page: P) => T[],
) => {
  const [items, setItems] = useState<T[]>([])
  const [cursor, setCursor] = useState<string | null>(first?.next_cursor ?? null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // A new first page: start over (during render, as React recommends for derived resets).
  const [shown, setShown] = useState(first)
  if (shown !== first) {
    setShown(first)
    setItems([])
    setCursor(first?.next_cursor ?? null)
    setError(null)
  }

  const loadMore = async () => {
    if (!cursor || loading) return
    setLoading(true)
    setError(null)
    try {
      const page = await apiGet<P>(pathFor(cursor))
      const found = itemsOf(page)
      setItems((current) => [...current, ...found.filter((item) => !current.some((known) => known.id === item.id))])
      setCursor(found.length ? page.next_cursor : null)
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  return { items, hasMore: Boolean(cursor), loading, error, loadMore }
}
