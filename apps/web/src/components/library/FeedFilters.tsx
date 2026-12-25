import { useState } from 'react'
import { FEED_KINDS, NETWORKS_NOTE, useFeedFilter } from '../../lib/filters'
import { TREND_PERIODS } from '../../lib/periods'
import { SingleSelect } from '../Choice'
import { NetworkChoice } from './NetworkChoice'
import { FilterButton, FilterTabsDialog, type FilterTab } from '../FilterTabs'
import { t } from '../../lib/i18n'

// «Filtrar» of a list of posts (useFeedFilter) and its dialog (how many are in use, on the
// button). `networks`: those the list can have; the «Redes» tab only when there are several.
export const FeedFilters = ({ networks, done = t('feedFilters.done') }: { networks: string[]; done?: string }) => {
  const { filter, count, setNetworks, setPeriod, setKind, clear } = useFeedFilter(networks)
  const [open, setOpen] = useState(false)

  const tabs: FilterTab[] = [
    ...(networks.length > 1
      ? [
          {
            id: 'networks',
            label: t('feedFilters.networks'),
            count: filter.networks.length,
            note: NETWORKS_NOTE,
            content: <NetworkChoice networks={networks} values={filter.networks} onChange={setNetworks} />,
          },
        ]
      : []),
    {
      id: 'period',
      label: t('feedFilters.period'),
      count: filter.period ? 1 : 0,
      note: t('feedFilters.periodNote'),
      content: (
        <SingleSelect
          label={t('feedFilters.period')}
          options={TREND_PERIODS.map((item) => ({ value: item.id, label: item.label }))}
          value={filter.period}
          none={t('feedFilters.anyDate')}
          searchable={false}
          onChange={setPeriod}
        />
      ),
    },
    {
      id: 'kind',
      label: t('feedFilters.kind'),
      count: filter.kind ? 1 : 0,
      note: t('feedFilters.kindNote'),
      content: (
        <SingleSelect
          label={t('feedFilters.kind')}
          options={FEED_KINDS}
          value={filter.kind}
          none={t('feedFilters.all')}
          searchable={false}
          onChange={setKind}
        />
      ),
    },
  ]

  return (
    <div className="feed-filters">
      <FilterButton count={count} onClick={() => setOpen(true)} />
      <FilterTabsDialog open={open} onClose={() => setOpen(false)} title={t('feedFilters.title')} done={done} tabs={tabs} onClear={clear} />
    </div>
  )
}
