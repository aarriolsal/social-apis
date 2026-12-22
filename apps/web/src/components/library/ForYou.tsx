import { useCallback, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { invalidate } from '../../lib/api'
import { useFeed, type FeedEntry } from '../../lib/feed'
import { formatCount, formatRelative } from '../../lib/format'
import type { NetworkLibraryItem } from '../../lib/library'
import { networkById } from '../../networks'
import { Avatar, VerifiedBadge } from '../Avatar'
import { Icon } from '../Icons'
import { NetworkMark } from '../NetworkMark'

const PAGE = 20

const loaderOf = (network: string) => networkById(network)?.feed

export const FeedCard = ({ entry }: { entry: FeedEntry }) => {
  const network = networkById(entry.network)
  return (
    <li>
      <Link to={entry.path} className="feed-card">
        <Avatar src={entry.author.avatar} name={entry.author.name} size={40} />
        <span className="feed-body">
          <span className="feed-head">
            <strong>{entry.author.name}</strong>
            {entry.author.verified && <VerifiedBadge />}
            {entry.author.handle && entry.author.handle !== entry.author.name && (
              <span className="muted feed-handle">@{entry.author.handle}</span>
            )}
            {entry.created_at && <span className="muted">· {formatRelative(entry.created_at)}</span>}
            {network && (
              <span className="feed-network">
                <NetworkMark network={network} size={16} />
              </span>
            )}
          </span>
          {entry.text && <span className="feed-text">{entry.text}</span>}
          {(entry.likes != null || entry.replies != null) && (
            <span className="feed-metrics muted">
              {entry.likes != null && (
                <span title="Me gusta">
                  <Icon name="heart" size={13} /> {formatCount(entry.likes)}
                </span>
              )}
              {entry.replies != null && (
                <span title="Respuestas">
                  <Icon name="reply" size={13} /> {formatCount(entry.replies)}
                </span>
              )}
            </span>
          )}
        </span>
        {entry.image && (
          <span className="feed-thumb">
            <img src={entry.image} alt="" loading="lazy" referrerPolicy="no-referrer" />
            {entry.video && (
              <span className="feed-play">
                <Icon name="play" size={14} filled />
              </span>
            )}
          </span>
        )}
      </Link>
    </li>
  )
}

// Posts of any network as cards, in a grid (also used by X's trends).
export const FeedGrid = ({ entries }: { entries: FeedEntry[] }) => (
  <ul className="feed-list">
    {entries.map((entry) => (
      <FeedCard key={`${entry.network}:${entry.id}`} entry={entry} />
    ))}
  </ul>
)

// «Para ti»: what the followed profiles, tags… have published, mixed and newest first.
// `start`: what to show while nothing is followed (e.g. a network's examples).
export const ForYou = ({ items, start }: { items: NetworkLibraryItem[]; start?: ReactNode }) => {
  const [reload, setReload] = useState(0)
  const [shown, setShown] = useState(PAGE)
  const feed = useFeed(items, loaderOf, reload)
  const refresh = useCallback(() => {
    invalidate('/api/')
    setReload((value) => value + 1)
  }, [])

  return (
    <section className="for-you">
      {items.length > 0 && (
        <div className="tab-toolbar">
          <span className="muted">
            {feed.entries.length} publicaciones de {feed.total} {feed.total === 1 ? 'seguido' : 'seguidos'}
          </span>
          <span className="section-actions">
            {feed.loading > 0 && (
              <span className="muted">
                Cargando {feed.loading} de {feed.total}…
              </span>
            )}
            <button type="button" className="text-button" onClick={refresh} disabled={feed.loading > 0}>
              <Icon name="refresh" size={14} /> Actualizar
            </button>
          </span>
        </div>
      )}

      {items.length === 0 ? (
        <div className="hint">
          <p>
            Pulsa <strong>Seguir</strong> en un perfil, tema, lugar o comunidad: aquí verás lo último que publica, junto con lo
            del resto de lo que sigues.
          </p>
          {start}
        </div>
      ) : feed.entries.length === 0 ? (
        feed.loading > 0 ? (
          <div className="skeleton-card">
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line short" />
          </div>
        ) : (
          <p className="hint">Lo que sigues no ha publicado nada que se pueda ver.</p>
        )
      ) : (
        <>
          <FeedGrid entries={feed.entries.slice(0, shown)} />
          {feed.entries.length > shown && (
            <button type="button" className="load-more" onClick={() => setShown((value) => value + PAGE)}>
              Ver más
            </button>
          )}
        </>
      )}

      {feed.failed.length > 0 && (
        <p className="muted feed-failed">
          No se pudo cargar: {feed.failed.map((item) => item.label).join(', ')}. Pulsa «Actualizar» para volver a intentarlo.
        </p>
      )}
    </section>
  )
}
