import { Link } from 'react-router'
import { useHistory, type LibraryItem } from '../../lib/library'
import { formatRelative } from '../../lib/format'
import { Avatar } from '../Avatar'
import { Icon } from '../Icons'

const KIND_LABEL: Record<LibraryItem['kind'], string> = {
  profile: 'Perfil',
  post: 'Post',
  tag: 'Tag',
  search: 'Búsqueda',
  place: 'Lugar',
  community: 'Comunidad',
}

const ItemIcon = ({ item }: { item: LibraryItem }) => {
  if (item.image) return <Avatar src={item.image} name={item.label} size={32} />
  return <span className="suggestion-icon">{item.kind === 'tag' ? '#' : <Icon name="search" size={16} />}</span>
}

export const RecentList = ({ network }: { network: string }) => {
  const { items, clear, remove } = useHistory(network)

  return (
    <section className="home-section">
      <div className="section-head">
        <h2>Recientes</h2>
        {items.length > 0 && (
          <button type="button" className="text-button" onClick={clear}>
            Borrar historial
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="hint">Lo que visites (perfiles, posts, tags y búsquedas) aparecerá aquí.</p>
      ) : (
        <ul className="recent-list">
          {items.map((item) => (
            <li key={`${item.kind}:${item.key}`}>
              <Link to={item.path} className="recent-item">
                <ItemIcon item={item} />
                <span className="recent-text">
                  <span className="recent-label">{item.label}</span>
                  {item.sublabel && <span className="muted recent-sublabel">{item.sublabel}</span>}
                </span>
                <small className="muted recent-meta">
                  {KIND_LABEL[item.kind]} · {formatRelative(new Date(item.at).toISOString())}
                </small>
              </Link>
              <button type="button" className="icon-button" onClick={() => remove(item)} aria-label={`Quitar ${item.label} del historial`}>
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
