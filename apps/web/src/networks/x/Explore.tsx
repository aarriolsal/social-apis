import { Trans } from 'react-i18next'
import { Link } from 'react-router'
import { FeedFilters } from '../../components/library/FeedFilters'
import { PagedFeed } from '../../components/library/PagedFeed'
import { useFeedFilter } from '../../lib/filters'
import { sourcePaths, summarizeStates, uniqueEntries, usePagedSources } from '../../lib/sources'
import { useXExplore } from './exploreFeed'
import { NETWORK } from './shared'
import { t } from '../../lib/i18n'

const NETWORK_IDS = [NETWORK]
// Who the messages name (a network doesn't import the list of networks).
const X = { id: NETWORK, name: 'X' }

// «Explorar» of X: the account's «Para ti», what X recommends to it (x.com/home), page after
// page. Logged out X has no home: it asks to connect the account.
export const XExplorePage = () => {
  const explore = useXExplore()
  const paged = usePagedSources([explore])
  const status = summarizeStates([{ network: X, states: paged.states }])
  const filters = useFeedFilter(NETWORK_IDS)
  const entries = filters.apply(uniqueEntries(paged.lists[0]))

  if (status.unavailable.length)
    return (
      <div className="error-state" role="status">
        <strong>{t('x.needsAccountTitle')}</strong>
        <span>
          <Trans i18nKey="x.exploreNeeds" components={{ link: <Link to="/perfil?tab=accounts" /> }} />
        </span>
      </div>
    )

  return (
    <section className="for-you">
      <div className="tab-toolbar">
        <FeedFilters networks={NETWORK_IDS} />
      </div>
      <PagedFeed
        entries={entries}
        more={paged.more}
        loading={status.loading}
        failed={status.failed}
        what={t('x.forYou')}
        empty={filters.count ? t('home.exploreNoneFiltered') : t('x.noRecommendations')}
        paths={sourcePaths([explore])}
      />
    </section>
  )
}
