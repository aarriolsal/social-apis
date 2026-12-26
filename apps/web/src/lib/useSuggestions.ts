// What a search box lists: the last searches made in it while empty, and what the source
// suggests for what's typed (asked for once typing pauses, the old question given up).
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAllLibrary } from './library'
import type { SearchSource, Suggestion, SuggestionGroup } from './search'

const DEBOUNCE_MS = 250
// Searches listed when the box is empty.
const RECENT = 5
const NO_HISTORY: string[] = []

// The last searches made in the box (of its networks), newest first, without repeats.
export const useRecentSearches = (source: SearchSource): Suggestion[] => {
  const history = useAllLibrary(source.history ?? NO_HISTORY, 'history')
  return useMemo(() => {
    const seen = new Set<string>()
    const items: Suggestion[] = []
    for (const item of history) {
      if (item.kind !== 'search' || seen.has(item.path) || items.length >= RECENT) continue
      seen.add(item.path)
      items.push({
        id: `recent:${item.path}`,
        kind: 'search',
        label: item.key,
        sublabel: item.sublabel ?? source.historyLabel?.(item.network),
        path: item.path,
      })
    }
    return items
  }, [history, source])
}

// The source's suggestions for `value` (groups without items left out); `onAsk` when a new
// question goes out (the box then forgets which one was chosen).
export const useSuggestions = (source: SearchSource, value: string, onAsk: () => void) => {
  const [groups, setGroups] = useState<SuggestionGroup[]>([])
  const [loading, setLoading] = useState(false)
  // The latest one, without asking again when only it changes (a new one each render).
  const ask = useRef(onAsk)
  ask.current = onAsk
  useEffect(() => {
    const query = value.trim()
    const controller = new AbortController()
    const live = () => !controller.signal.aborted
    const timer = setTimeout(() => {
      if (!query) {
        setGroups([])
        setLoading(false)
        return
      }
      setLoading(true)
      const show = (result: SuggestionGroup[]) => {
        if (live()) setGroups(result.filter((group) => group.items.length > 0))
      }
      ask.current()
      source
        .suggest(query, controller.signal, show)
        .then(show)
        .catch(() => live() && setGroups([]))
        .finally(() => live() && setLoading(false))
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [source, value])
  return { groups, loading }
}
