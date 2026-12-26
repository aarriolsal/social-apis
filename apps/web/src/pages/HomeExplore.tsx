import { FeedFilters } from '../components/library/FeedFilters'
import { PagedFeed } from '../components/library/PagedFeed'
import { useFeedFilter } from '../lib/filters'
import { sourcePaths, summarizeStates, useGrowingInterleave, usePagedSources } from '../lib/sources'
import { NETWORKS, type Network } from '../networks'
import { t } from '../lib/i18n'

// The networks that give something to discover (fixed: their hooks are always called, in order).
const EXPLORING = NETWORKS.filter((network): network is Network & Required<Pick<Network, 'useExplore'>> => Boolean(network.useExplore))
const EXPLORING_IDS = EXPLORING.map((network) => network.id)

// «Explorar» of the home page: what the networks give to discover (X's «Para ti» of the
// account, TikTok's videos…), mixed, page after page.
export const HomeExplore = () => {
  const sources = EXPLORING.map((network) => network.useExplore())
  const paged = usePagedSources(sources)
  const status = summarizeStates(EXPLORING.map((network, index) => ({ network, states: [paged.states[index]] })))
  const filters = useFeedFilter(EXPLORING_IDS)
  // As they come, one of each network in turn; each later page below.
  const entries = filters.apply(useGrowingInterleave(paged.lists, !status.loading.length))

  return (
    <section className="for-you">
      <div className="tab-toolbar">
        <FeedFilters networks={EXPLORING_IDS} />
        {status.unavailable.map(({ network, reason }) => (
          <span key={network.id} className="muted">
            {t('home.without', { network: network.name, reason })}
          </span>
        ))}
      </div>
      <PagedFeed
        entries={entries}
        more={paged.more}
        loading={status.loading}
        failed={status.failed}
        what={t('what.explore')}
        empty={filters.count ? t('home.exploreNoneFiltered') : t('home.exploreNone')}
        paths={sourcePaths(sources)}
      />
    </section>
  )
}
