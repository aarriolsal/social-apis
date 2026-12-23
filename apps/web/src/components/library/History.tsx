import { useState } from 'react'
import { Link } from 'react-router'
import { clearHistory, removeVisit, type LibraryItem, type NetworkLibraryItem } from '../../lib/library'
import { networkById } from '../../networks'
import { Avatar } from '../Avatar'
import { ConfirmDialog } from '../Dialog'
import { Icon } from '../Icons'
import { NetworkMark } from '../NetworkMark'
import { KIND_LABEL } from './shared'

type Filter = 'all' | 'profile' | 'post' | 'search' | 'topic'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Todo' },
  { id: 'profile', label: 'Perfiles' },
  { id: 'post', label: 'Posts' },
  { id: 'search', label: 'Búsquedas' },
  { id: 'topic', label: 'Temas y lugares' },
]

const matches = (filter: Filter, kind: LibraryItem['kind']) =>
  filter === 'all' || (filter === 'topic' ? kind === 'tag' || kind === 'place' || kind === 'community' : kind === filter)

const DAY = 86_400_000

const startOfToday = () => {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  return start.getTime()
}

// Groups by when it was visited, relative to today.
const groupOf = (at: number, today: number) => {
  if (at >= today) return 'Hoy'
  if (at >= today - DAY) return 'Ayer'
  if (at >= today - 6 * DAY) return 'Esta semana'
  if (at >= today - 29 * DAY) return 'Este mes'
  return 'Antes'
}

const time = new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' })
const date = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' })

// «Historial»: everything opened, by day, with a filter by kind.
export const History = ({ items, networks }: { items: NetworkLibraryItem[]; networks: string[] }) => {
  const [confirming, setConfirming] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const visible = items.filter((item) => matches(filter, item.kind))
  // The account column only when some item has one.
  const withAccounts = visible.some((item) => item.account)
  const [today] = useState(startOfToday)

  const groups: { label: string; items: NetworkLibraryItem[] }[] = []
  for (const item of visible) {
    const label = groupOf(item.at, today)
    const last = groups.at(-1)
    if (last?.label === label) last.items.push(item)
    else groups.push({ label, items: [item] })
  }

  return (
    <section className="panel">
      <div className="section-head">
        <h2>Historial</h2>
        {items.length > 0 && (
          <button type="button" className="text-button" onClick={() => setConfirming(true)}>
            Borrar todo
          </button>
        )}
        <ConfirmDialog
          open={confirming}
          title="¿Borrar todo el historial?"
          confirmLabel="Borrar"
          danger
          onConfirm={() => clearHistory(networks)}
          onCancel={() => setConfirming(false)}
        />
      </div>
      {items.length === 0 ? (
        <p className="hint">Los perfiles, posts, temas y búsquedas que abras aparecerán aquí, por días.</p>
      ) : (
        <>
          <div className="history-filters" role="tablist" aria-label="Tipo">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={filter === item.id}
                className={filter === item.id ? 'chip active' : 'chip'}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {groups.length === 0 && <p className="hint">Nada de este tipo.</p>}
          {groups.map((group) => (
            <div key={group.label} className="history-group">
              <h3 className="history-day">{group.label}</h3>
              <ul className="library-list">
                {group.items.map((item) => {
                  const network = networkById(item.network)
                  return (
                    <li key={`${item.network}:${item.kind}:${item.key}`} className="library-item">
                      <Link to={item.path} className="library-row">
                        {item.image ? (
                          <Avatar src={item.image} name={item.label} size={32} />
                        ) : (
                          <span className="library-icon small">
                            {item.kind === 'tag' ? '#' : <Icon name={item.kind === 'search' ? 'search' : 'clock'} size={14} />}
                          </span>
                        )}
                        <span className="library-text">
                          <strong>{item.label}</strong>
                          <small className="muted">
                            {KIND_LABEL[item.kind]}
                            {item.sublabel ? ` · ${item.sublabel}` : ''}
                          </small>
                        </span>
                        <span className="library-meta">
                          {withAccounts && (
                            <small className="library-account muted" title={item.account ? `Con la cuenta ${item.account}` : undefined}>
                              {item.account ? (item.account.startsWith('@') ? item.account : `@${item.account}`) : ''}
                            </small>
                          )}
                          {network ? (
                            <NetworkMark network={network} size={16} />
                          ) : (
                            <span className="library-all" title="Todas las redes">
                              <Icon name="layers" size={14} />
                            </span>
                          )}
                          <small className="muted">
                            {group.label === 'Hoy' || group.label === 'Ayer' ? time.format(item.at) : date.format(item.at)}
                          </small>
                        </span>
                      </Link>
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => removeVisit(item.network, item)}
                        aria-label={`Quitar ${item.label} del historial`}
                      >
                        <Icon name="close" size={14} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </>
      )}
    </section>
  )
}
