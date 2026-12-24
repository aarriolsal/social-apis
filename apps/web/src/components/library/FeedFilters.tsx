import { useState } from 'react'
import { useFeedFilter, FEED_KINDS } from '../../lib/feedFilters'
import { TREND_PERIODS } from '../../lib/periods'
import { networkById } from '../../networks'
import { MultiSelect, SingleSelect } from '../Choice'
import { FilterButton, FilterPill, FilterTabsDialog, type FilterTab } from '../FilterTabs'

// «Filtrar» of a list of posts (useFeedFilter), with the dialog and the filters in use next to
// it. `networks`: those the list can have; the «Redes» tab only when there are several.
export const FeedFilters = ({ networks, done = 'Ver publicaciones' }: { networks: string[]; done?: string }) => {
  const { filter, count, update } = useFeedFilter(networks)
  const [open, setOpen] = useState(false)
  const name = (id: string) => networkById(id)?.name ?? id

  const tabs: FilterTab[] = [
    ...(networks.length > 1
      ? [
          {
            id: 'networks',
            label: 'Redes',
            count: filter.networks.length,
            note: 'De qué redes ver las publicaciones (al menos una).',
            content: (
              <MultiSelect
                label="Redes"
                options={networks.map((id) => ({ value: id, label: name(id) }))}
                values={filter.networks.length ? filter.networks : networks}
                searchable={false}
                clearable={false}
                onChange={(values) =>
                  update((next) => {
                    if (!values.length) return
                    if (values.length === networks.length) next.delete('redes')
                    else next.set('redes', values.join(','))
                  })
                }
              />
            ),
          },
        ]
      : []),
    {
      id: 'period',
      label: 'Periodo',
      count: filter.period ? 1 : 0,
      note: 'Solo las publicadas en ese tiempo.',
      content: (
        <SingleSelect
          label="Periodo"
          options={TREND_PERIODS.map((item) => ({ value: item.id, label: item.label }))}
          value={filter.period}
          none="Cualquier fecha"
          searchable={false}
          onChange={(value) => update({ periodo: value })}
        />
      ),
    },
    {
      id: 'kind',
      label: 'Tipo',
      count: filter.kind ? 1 : 0,
      note: 'Según lo que llevan: fotos, vídeo o nada más que texto.',
      content: (
        <SingleSelect
          label="Tipo"
          options={FEED_KINDS}
          value={filter.kind}
          none="Todas"
          searchable={false}
          onChange={(value) => update({ tipo: value })}
        />
      ),
    },
  ]

  return (
    <div className="feed-filters">
      <FilterButton count={count} onClick={() => setOpen(true)} />
      {count > 0 && (
        <ul className="trend-filter-pills">
          {filter.networks.map((id) => (
            <FilterPill
              key={id}
              onRemove={() =>
                update((next) => {
                  const rest = filter.networks.filter((other) => other !== id)
                  if (rest.length) next.set('redes', rest.join(','))
                  else next.delete('redes')
                })
              }
            >
              {name(id)}
            </FilterPill>
          ))}
          {filter.period && (
            <FilterPill onRemove={() => update({ periodo: null })}>
              {TREND_PERIODS.find((item) => item.id === filter.period)?.label}
            </FilterPill>
          )}
          {filter.kind && (
            <FilterPill onRemove={() => update({ tipo: null })}>{FEED_KINDS.find((item) => item.value === filter.kind)?.label}</FilterPill>
          )}
        </ul>
      )}
      <FilterTabsDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Filtrar publicaciones"
        done={done}
        tabs={tabs}
        onClear={() => update({ redes: null, periodo: null, tipo: null })}
      />
    </div>
  )
}
