import { describe, expect, test } from 'bun:test'
import type { SearchSource, SuggestionGroup } from '../../src/lib/search'
import { withDom } from '../dom'

// No server here: whatever the library or the preferences would send, it just says no.
const load = withDom(async () => {
  globalThis.fetch = Object.assign(() => Promise.resolve(new Response('{}', { status: 401 })), { preconnect: () => {} })
  return {
    ...(await import('../../src/lib/useSuggestions')),
    ...(await import('../../src/lib/library')),
    ...(await import('@testing-library/react')),
  }
})

const source = (suggest: SearchSource['suggest']): SearchSource => ({
  placeholder: '',
  history: ['x'],
  historyLabel: () => 'X',
  resolve: () => null,
  suggest,
})

describe('what a search box lists', () => {
  test('empty: the last searches of its networks, newest first, each once', () => {
    const { useRecentSearches, recordVisit, clearAllHistory, renderHook, cleanup } = load()
    clearAllHistory()
    recordVisit('x', { kind: 'search', key: 'luna', label: 'luna', path: '/x/search?q=luna' })
    recordVisit('x', { kind: 'profile', key: 'nasa', label: '@nasa', path: '/x/@nasa' })
    recordVisit('x', { kind: 'search', key: 'marte', label: 'marte', path: '/x/search?q=marte' })
    recordVisit('threads', { kind: 'search', key: 'otra', label: 'otra', path: '/threads/search?q=otra' })
    const { result } = renderHook(() => useRecentSearches(source(async () => [])))
    expect(result.current.map((item) => [item.label, item.sublabel, item.id])).toEqual([
      ['marte', 'X', 'recent:/x/search?q=marte'],
      ['luna', 'X', 'recent:/x/search?q=luna'],
    ])
    clearAllHistory()
    cleanup()
  })

  test('typed: the source asked once typing pauses, groups without items left out', async () => {
    const { useSuggestions, renderHook, waitFor, cleanup } = load()
    const asked: string[] = []
    let asks = 0
    const groups: SuggestionGroup[] = [
      { title: 'Perfiles', items: [{ id: '1', kind: 'profile', label: '@nasa', path: '/x/@nasa' }] },
      { items: [] },
    ]
    const box = source(async (input) => {
      asked.push(input)
      return groups
    })
    const { result, rerender } = renderHook(({ value }) => useSuggestions(box, value, () => asks++), { initialProps: { value: 'na' } })
    rerender({ value: 'nasa ' })
    await waitFor(() => expect(result.current.groups).toHaveLength(1))
    expect(asked).toEqual(['nasa'])
    expect(asks).toBe(1)
    expect(result.current.loading).toBe(false)
    rerender({ value: '  ' })
    await waitFor(() => expect(result.current.groups).toEqual([]))
    cleanup()
  })

  test('a source that fails lists nothing', async () => {
    const { useSuggestions, renderHook, waitFor, cleanup } = load()
    const { result } = renderHook(() =>
      useSuggestions(
        source(() => Promise.reject(new Error('no'))),
        'x',
        () => {},
      ),
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.groups).toEqual([])
    cleanup()
  })
})
