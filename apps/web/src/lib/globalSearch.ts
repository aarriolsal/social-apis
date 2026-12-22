import type { Network } from '../networks'
import type { SearchSource, Suggestion, SuggestionGroup } from './search'

export const globalSearchPath = (query: string) => `/search?q=${encodeURIComponent(query.trim())}`

// Search box that asks every enabled network at once and groups the suggestions by network.
export const globalSearch = (networks: Network[]): SearchSource => {
  const searchable = networks.filter((network) => network.enabled && network.search)

  return {
    placeholder: `Buscar en ${searchable.map((network) => network.name).join(', ')}…`,
    // A link to a network opens it; anything else goes to the results of all networks.
    resolve: (input) => {
      if (!input.trim()) return null
      for (const network of searchable) {
        const path = network.search!.resolveLink(input)
        if (path) return path
      }
      return globalSearchPath(input)
    },
    suggest: async (input, signal, update) => {
      // A link belongs to one network: only that network suggests (it opens the link).
      const owner = searchable.find((network) => network.search!.resolveLink(input))
      if (owner) return [{ title: owner.name, items: await owner.search!.suggest(input, signal, () => undefined) }]

      const everywhere: SuggestionGroup = {
        items: [
          {
            id: 'global-search',
            kind: 'search',
            label: `Ver resultados de «${input}» en todas las redes`,
            path: globalSearchPath(input),
          },
        ],
      }

      // Each network fills its group as its suggestions arrive.
      const groups: SuggestionGroup[] = searchable.map((network) => ({ title: network.name, items: [] }))
      const current = () => [...groups, everywhere]
      const prefix = (networkId: string, items: Suggestion[]) =>
        items.map((item) => ({ ...item, id: `${networkId}:${item.id}` }))

      await Promise.all(
        searchable.map((network, index) =>
          network
            .search!.suggest(input, signal, (items) => {
              groups[index] = { ...groups[index], items: prefix(network.id, items) }
              update(current())
            })
            .then((items) => {
              groups[index] = { ...groups[index], items: prefix(network.id, items) }
            })
            // A failing network keeps whatever it had shown.
            .catch(() => undefined),
        ),
      )
      return current()
    },
  }
}
