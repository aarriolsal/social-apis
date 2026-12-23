import { useState, type CSSProperties, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Icon } from '../components/Icons'
import { JsonLinks } from '../components/JsonLinks'
import { NetworkMark } from '../components/NetworkMark'
import { Async } from '../components/States'
import { apiSend, invalidate, useApi } from '../lib/api'
import { formatCount, formatRelative } from '../lib/format'
import { networkById } from '../networks'

type Target = {
  network: string
  kind: string
  key: string
  source: 'follow' | 'seed' | 'discovered'
  state: 'active' | 'pending' | 'rejected' | 'paused'
  next_run: string
  last_ok: string | null
  last_error: string | null
  cursor: { before?: number | null; pages?: number }
  note: string | null
  size: number | null
}

type Jobs = {
  settings: { enabled: boolean; followMinutes: number; indexMinutes: number; telegramIndexMax: number; telegramMinSubscribers: number }
  groups: { network: string; source: string; state: string; targets: number; due: number; last_ok: string | null }[]
  errors: { network: string; kind: string; key: string; last_error: string; fails: number; last_run: string }[]
  telegram_index: Target[]
}

const JOBS_PATH = '/api/jobs'

const STATE_LABEL = { active: 'Activo', pending: 'Por comprobar', rejected: 'Descartado', paused: 'En pausa' } as const
const STATE_TAG = { active: 'ok', pending: '', rejected: 'outline', paused: 'warn' } as const
const SOURCE_LABEL = { follow: 'seguidos', seed: 'añadidos', discovered: 'descubiertos' } as const

// The totals in a line, then one card per network: what it watches and when it last read.
const Summary = ({ jobs }: { jobs: Jobs }) => {
  const live = jobs.groups.filter((group) => group.state !== 'rejected')
  const total = (filter: (group: Jobs['groups'][number]) => boolean) => live.filter(filter).reduce((sum, group) => sum + group.targets, 0)
  const byNetwork = new Map<string, { targets: number; due: number; last_ok: string | null }>()
  for (const group of live) {
    const known = byNetwork.get(group.network) ?? { targets: 0, due: 0, last_ok: null }
    known.targets += group.targets
    known.due += group.due
    if (group.last_ok && (!known.last_ok || group.last_ok > known.last_ok)) known.last_ok = group.last_ok
    byNetwork.set(group.network, known)
  }

  return (
    <>
      <ul className="archive-figures">
        {(['follow', 'seed', 'discovered'] as const).map((source) => (
          <li key={source}>
            <strong>{total((group) => group.source === source)}</strong> {SOURCE_LABEL[source]}
          </li>
        ))}
        <li>
          <strong>{live.reduce((sum, group) => sum + group.due, 0)}</strong> pendientes
        </li>
        <li>
          <Icon name="refresh" size={14} /> <strong>{jobs.settings.followMinutes} min</strong> seguidos
        </li>
        <li>
          <Icon name="refresh" size={14} /> <strong>{jobs.settings.indexMinutes} min</strong> índice
        </li>
      </ul>

      {byNetwork.size > 0 && (
        <div className="archive-networks">
          {[...byNetwork].map(([id, info]) => {
            const network = networkById(id)
            if (!network) return null
            return (
              <div key={id} className="archive-network static" style={{ '--network': network.color } as CSSProperties}>
                <span className="archive-network-head">
                  <NetworkMark network={network} size={20} />
                  {network.name}
                </span>
                <strong>{info.targets}</strong>
                <small className="muted">
                  {info.last_ok ? formatRelative(info.last_ok) : '—'}
                  {info.due > 0 && ` · ${info.due} pendientes`}
                </small>
              </div>
            )
          })}
        </div>
      )}

      {jobs.errors.length > 0 && (
        <section className="archive-block">
          <h2 className="archive-block-title">
            Errores <span className="archive-count">{jobs.errors.length}</span>
          </h2>
          <ul className="index-errors">
            {jobs.errors.map((error) => {
              const network = networkById(error.network)
              return (
                <li key={`${error.network}:${error.kind}:${error.key}`}>
                  {network && <NetworkMark network={network} size={16} />}
                  <strong>{error.key}</strong>
                  <span className="index-error-text">{error.last_error}</span>
                  <span className="account-badge warn">
                    {error.fails} {error.fails === 1 ? 'fallo' : 'fallos'}
                  </span>
                  <small className="muted">{formatRelative(error.last_run)}</small>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </>
  )
}

const AddChannel = ({ onAdded }: { onAdded: () => void }) => {
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    try {
      await apiSend('POST', '/api/jobs/targets', { key: value })
      setValue('')
      onAdded()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }
  return (
    <>
      <form className="archive-query index-add" onSubmit={submit}>
        <Icon name="plus" size={18} />
        <input value={value} onChange={(event) => setValue(event.target.value)} placeholder="@canal o enlace t.me" required />
        <button type="submit" className="primary-button">
          Añadir
        </button>
      </form>
      {error && <p className="error-text">{error}</p>}
    </>
  )
}

const IndexTable = ({ targets, onChange }: { targets: Target[]; onChange: () => void }) => {
  const remove = async (target: Target) => {
    await apiSend('DELETE', `/api/jobs/targets?network=telegram&kind=${target.kind}&key=${encodeURIComponent(target.key)}`)
    onChange()
  }
  if (!targets.length)
    return (
      <div className="archive-empty">
        <Icon name="search" size={28} />
      </div>
    )
  return (
    <div className="table-scroll">
      <table className="profile-networks index-table">
        <thead>
          <tr>
            <th>Canal</th>
            <th>Estado</th>
            <th>Suscriptores</th>
            <th>Páginas leídas</th>
            <th>Origen</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {targets.map((target) => (
            <tr key={target.key} className={target.state === 'rejected' ? 'muted' : undefined}>
              <td>
                <Link to={`/telegram/@${target.key}`} className="profile-network-name">
                  @{target.key}
                </Link>
              </td>
              <td title={target.last_error ?? (target.state === 'rejected' ? (target.note ?? undefined) : undefined)}>
                <span className={`account-badge ${target.last_error ? 'warn' : STATE_TAG[target.state]}`}>
                  {target.last_error ? 'Con errores' : STATE_LABEL[target.state]}
                </span>
              </td>
              <td>{target.size != null ? formatCount(target.size) : '—'}</td>
              <td>{target.cursor.pages ?? '—'}</td>
              <td className="muted">{target.state === 'rejected' ? '' : target.note}</td>
              <td>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => void remove(target)}
                  title="Quitar del índice"
                  aria-label="Quitar"
                >
                  <Icon name="close" size={16} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// /archivo/indice: the background jobs and the Telegram index (channels read regularly, so
// the Archive can search them without naming the channel).
export const ArchiveIndexPage = () => {
  const [round, setRound] = useState(0)
  const jobs = useApi<Jobs>(JOBS_PATH, round)
  // Answers are cached by path: drop it so the list is read again.
  const reload = () => {
    invalidate(JOBS_PATH)
    setRound((value) => value + 1)
  }
  const telegram = networkById('telegram')
  return (
    <div className="archive archive-home wide">
      <header className="archive-hero">
        <div className="archive-hero-top">
          <h1>
            Índice{' '}
            {jobs.status === 'success' && (
              <span className={`account-badge ${jobs.data.settings.enabled ? 'ok' : 'outline'}`}>
                {jobs.data.settings.enabled ? 'Activo' : 'Apagado'}
              </span>
            )}
          </h1>
          <Link to="/archivo" className="icon-pill">
            <Icon name="back" size={16} /> Archivo
          </Link>
        </div>
      </header>
      <Async state={jobs} rows={3}>
        {(data) => (
          <>
            <Summary jobs={data} />
            <section className="archive-block">
              <h2 className="archive-block-title">
                {telegram && <NetworkMark network={telegram} size={20} />} Telegram
                <span className="archive-count">
                  {data.telegram_index.filter((target) => target.state !== 'rejected').length} / {data.settings.telegramIndexMax}
                </span>
              </h2>
              <AddChannel onAdded={reload} />
              <IndexTable targets={data.telegram_index} onChange={reload} />
            </section>
          </>
        )}
      </Async>
      <JsonLinks paths={[JOBS_PATH]} />
    </div>
  )
}
