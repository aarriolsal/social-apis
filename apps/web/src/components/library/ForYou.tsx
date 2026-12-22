import { useCallback, useState, type ReactNode } from 'react'
import { invalidate } from '../../lib/api'
import { useFeed, type FeedEntry } from '../../lib/feed'
import type { NetworkLibraryItem } from '../../lib/library'
import { networkById } from '../../networks'
import { FeedPost } from './FeedPost'
import { Icon } from '../Icons'

const PAGE = 20

const loaderOf = (network: string) => networkById(network)?.feed

// Posts of any network one under another, like a social network's timeline (also X's trends).
export const FeedTimeline = ({ entries }: { entries: FeedEntry[] }) => (
  <div className="feed-timeline">
    {entries.map((entry) => (
      <FeedPost key={`${entry.network}:${entry.id}`} entry={entry} />
    ))}
  </div>
)

// «Para ti»: what the followed profiles, tags… have published, mixed and newest first.
// `start`: what to show instead while nothing is followed (a network's search and shortcuts).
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

      {items.length === 0 && start ? (
        start
      ) : items.length === 0 ? (
        <div className="hint">
          <p>
            Pulsa <strong>Seguir</strong> en un perfil, tema, lugar o comunidad: aquí verás lo último que publica, junto con lo
            del resto de lo que sigues.
          </p>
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
          <FeedTimeline entries={feed.entries.slice(0, shown)} />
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
