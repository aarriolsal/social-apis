// What a network plugs into the search boxes.

export type Suggestion = {
  id: string
  kind: 'profile' | 'tag' | 'post' | 'search'
  label: string
  sublabel?: string
  image?: string | null
  verified?: boolean
  path: string
}

export type SuggestionGroup = {
  // Shown above the group (e.g. the network name); omit for a single group.
  title?: string
  items: Suggestion[]
}

export type SearchAdapter = {
  placeholder: string
  // Page for what was typed when no suggestion is picked (Enter) in this network's search box.
  resolve: (input: string) => string | null
  // Page for a link or id that clearly belongs to this network (e.g. a threads.com URL), else null.
  // The global search box uses it to open links directly.
  resolveLink: (input: string) => string | null
  // Suggestions while typing. Sources can be slow, so `update` receives the
  // partial list each time one of them arrives; the promise resolves with the final list.
  suggest: (input: string, signal: AbortSignal, update: (items: Suggestion[]) => void) => Promise<Suggestion[]>
}

// Props of a search box: what to suggest and where Enter goes.
export type SearchSource = {
  placeholder: string
  // Whose searches it lists when empty (the «networks» of the history: ids, or 'all'), and
  // what to say under one of a network (its name, when several are listed).
  history?: string[]
  historyLabel?: (network: string) => string | undefined
  resolve: (input: string) => string | null
  suggest: (input: string, signal: AbortSignal, update: (groups: SuggestionGroup[]) => void) => Promise<SuggestionGroup[]>
}

// A single network's search box.
export const networkSource = (adapter: SearchAdapter): SearchSource => ({
  placeholder: adapter.placeholder,
  resolve: adapter.resolve,
  suggest: async (input, signal, update) => [{ items: await adapter.suggest(input, signal, (items) => update([{ items }])) }],
})

// Runs `sources` in parallel and reports their results in this order as each one
// arrives. A failing source counts as empty so it never hides the others.
export const progressive = async (sources: Promise<Suggestion[]>[], update: (items: Suggestion[]) => void): Promise<Suggestion[]> => {
  const results: (Suggestion[] | undefined)[] = sources.map(() => undefined)
  const current = () => results.flatMap((items) => items ?? [])

  await Promise.all(
    sources.map((source, index) =>
      source
        .catch(() => [])
        .then((items) => {
          results[index] = items
          update(current())
        }),
    ),
  )
  return current()
}
