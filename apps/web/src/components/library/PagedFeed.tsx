import type { ReactNode } from 'react'
import type { FeedEntry } from '../../lib/feed'
import type { MoreControl } from '../../lib/sources'
import { listNames, type Network } from '../../networks'
import { JsonLinks } from '../JsonLinks'
import { LoadMore } from '../LoadMore'
import { Loading } from '../States'
import { FeedTimeline } from './ForYou'

type NetworkName = Pick<Network, 'id' | 'name'>

// A list of posts from one or more networks that arrives page after page (usePagedSources):
// the posts, what is still loading, what failed, and a message when there's nothing.
// `what`: what is being loaded, for the messages («las tendencias», «lo»…).
export const PagedFeed = ({
  entries,
  more,
  loading,
  failed,
  what,
  empty,
  paths,
}: {
  entries: FeedEntry[]
  more: MoreControl
  loading: NetworkName[]
  failed: { network: NetworkName; message: string }[]
  what: string
  empty: ReactNode
  paths: string[]
}) => {
  const next = <LoadMore {...more} />
  const idle = !loading.length && !entries.length
  return (
    <>
      {entries.length > 0 && (
        <FeedTimeline
          entries={entries}
          footer={
            loading.length ? (
              <p className="muted load-more">
                Cargando {what} de {listNames(loading)}…
              </p>
            ) : (
              next
            )
          }
        />
      )}
      {loading.length > 0 && !entries.length && <Loading rows={3} />}
      {failed.map(({ network, message }) => (
        <p key={network.id} className="muted feed-failed">
          No se pudo cargar {what} de {network.name}: {message}.
        </p>
      ))}
      {idle && !failed.length && <p className="hint">{empty}</p>}
      {/* Filtered out everything that arrived: the next pages may have some. */}
      {idle && more.hasMore && next}
      <JsonLinks paths={paths} />
    </>
  )
}
