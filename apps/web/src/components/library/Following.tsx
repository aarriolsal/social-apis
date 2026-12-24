import { Link } from 'react-router'
import { removeFollow, type NetworkLibraryItem } from '../../lib/library'
import { formatCount } from '../../lib/format'
import { unreadOf, useUnread } from '../../lib/unread'
import { networkById } from '../../networks'
import { Avatar } from '../Avatar'
import { Icon } from '../Icons'
import { NetworkMark } from '../NetworkMark'
import { KIND_LABEL } from './shared'

// «Seguidos»: what you follow, to open it or stop following it.
// With how many posts each published since it was last seen.
export const Following = ({ items }: { items: NetworkLibraryItem[] }) => {
  const unread = useUnread()
  return (
    <section className="panel">
      <div className="section-head">
        <h2>Seguidos</h2>
        {items.length > 0 && <span className="muted">{items.length}</span>}
      </div>
      {items.length === 0 ? (
        <p className="hint">Aún no sigues nada. Pulsa «Seguir» en un perfil, tema, lugar o comunidad.</p>
      ) : (
        <ul className="library-list">
          {items.map((item) => {
            const network = networkById(item.network)
            const fresh = unreadOf(unread, item.network, item.kind, item.key)
            return (
              <li key={`${item.network}:${item.kind}:${item.key}`} className="library-item">
                <Link to={item.path} className="library-row">
                  {item.image ? (
                    <Avatar src={item.image} name={item.label} size={36} />
                  ) : (
                    <span className="library-icon">{item.kind === 'tag' ? '#' : <Icon name="user" size={16} />}</span>
                  )}
                  <span className="library-text">
                    <strong>{item.label}</strong>
                    <small className="muted">
                      {KIND_LABEL[item.kind]}
                      {item.sublabel ? ` · ${item.sublabel}` : ''}
                    </small>
                  </span>
                  {fresh > 0 && (
                    <small className="tab-badge" title={`${fresh} publicaciones nuevas desde la última vez`}>
                      {formatCount(fresh)}
                    </small>
                  )}
                  {network && <NetworkMark network={network} size={18} />}
                </Link>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => removeFollow(item.network, item)}
                  aria-label={`Dejar de seguir ${item.label}`}
                  title="Dejar de seguir"
                >
                  <Icon name="close" size={14} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
