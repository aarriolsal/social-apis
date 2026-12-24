import { useState } from 'react'
import { FEED_KINDS, NETWORKS_NOTE, useFeedFilter } from '../../lib/filters'
import { TREND_PERIODS } from '../../lib/periods'
import { SingleSelect } from '../Choice'
import { NetworkChoice } from './NetworkChoice'
import { FilterButton, FilterTabsDialog, type FilterTab } from '../FilterTabs'

// «Filtrar» of a list of posts (useFeedFilter) and its dialog (how many are in use, on the
// button). `networks`: those the list can have; the «Redes» tab only when there are several.
export const FeedFilters = ({ networks, done = 'Ver publicaciones' }: { networks: string[]; done?: string }) => {
  const { filter, count, setNetworks, setPeriod, setKind, clear } = useFeedFilter(networks)
  const [open, setOpen] = useState(false)

  const tabs: FilterTab[] = [
    ...(networks.length > 1
      ? [
          {
            id: 'networks',
            label: 'Redes',
            count: filter.networks.length,
            note: NETWORKS_NOTE,
            content: <NetworkChoice networks={networks} values={filter.networks} onChange={setNetworks} />,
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
          onChange={setPeriod}
        />
      ),
    },
    {
      id: 'kind',
      label: 'Tipo',
      count: filter.kind ? 1 : 0,
      note: 'Según lo que llevan: fotos, vídeo o nada más que texto.',
      content: <SingleSelect label="Tipo" options={FEED_KINDS} value={filter.kind} none="Todas" searchable={false} onChange={setKind} />,
    },
  ]

  return (
    <div className="feed-filters">
      <FilterButton count={count} onClick={() => setOpen(true)} />
      <FilterTabsDialog open={open} onClose={() => setOpen(false)} title="Filtrar publicaciones" done={done} tabs={tabs} onClear={clear} />
    </div>
  )
}
