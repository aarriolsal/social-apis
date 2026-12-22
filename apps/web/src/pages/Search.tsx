import { useSearchParams } from 'react-router'
import { Tabs } from '../components/Tabs'
import { useTab, type Tab } from '../lib/useTab'
import { NETWORKS } from '../networks'

const networks = NETWORKS.filter((network) => network.enabled && network.SearchSection)

// "Todas" shows a preview of each network; each network's tab, all its results.
const TABS: Tab<string>[] = [{ id: 'all', label: 'Todas' }, ...networks.map((network) => ({ id: network.id, label: network.name }))]

// Results of the global search box.
export const GlobalSearchPage = () => {
  const [params] = useSearchParams()
  const query = params.get('q')?.trim() ?? ''
  const [tab, setTab] = useTab(TABS)
  const current = networks.find((network) => network.id === tab)

  if (!query) return <p className="empty">Escribe algo en el buscador.</p>

  return (
    <>
      <header className="page-header">
        <p className="muted">{current ? `Resultados en ${current.name}` : 'Resultados en todas las redes'}</p>
        <h1>{query}</h1>
      </header>
      <Tabs tabs={TABS} current={tab} onSelect={(id) => setTab(id)} />

      {current?.SearchSection ? (
        // key: start fresh (filters, scroll) when switching networks or queries.
        <section key={`${current.id}:${query}`} className="network-results">
          <current.SearchSection query={query} full />
        </section>
      ) : (
        networks.map(({ id, name, SearchSection }) => (
          <section key={`${id}:${query}`} className="network-results">
            <div className="section-head">
              <h2>{name}</h2>
              <button type="button" className="text-button" onClick={() => setTab(id)}>
                Ver todo en {name} →
              </button>
            </div>
            {SearchSection && <SearchSection query={query} />}
          </section>
        ))
      )}
    </>
  )
}
