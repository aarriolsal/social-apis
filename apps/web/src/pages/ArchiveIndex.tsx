import { useState, type FormEvent } from 'react'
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
const SOURCE_LABEL = { follow: 'Seguidos', seed: 'Añadidos a mano', discovered: 'Descubiertos' } as const

const Summary = ({ jobs }: { jobs: Jobs }) => {
  const total = (filter: (group: Jobs['groups'][number]) => boolean) =>
    jobs.groups.filter(filter).reduce((sum, group) => sum + group.targets, 0)
  return (
    <section>
      <p className="muted">
        {jobs.settings.enabled ? (
          <>
            El servidor refresca solo lo que se sigue cada {jobs.settings.followMinutes} minutos y los canales del índice cada{' '}
            {jobs.settings.indexMinutes}, a ritmo bajo. Lo que trae se guarda en el <Link to="/archivo">Archivo</Link> y sale al momento en
            «Para ti».
          </>
        ) : (
          <>Los trabajos en segundo plano están apagados en este servidor (JOBS_WORKER): solo se guarda lo que se abre.</>
        )}
      </p>
      <ul className="chips">
        {(['follow', 'seed', 'discovered'] as const).map((source) => (
          <li key={source} className="chip">
            {SOURCE_LABEL[source]}: <strong>{total((group) => group.source === source && group.state !== 'rejected')}</strong>
          </li>
        ))}
        <li className="chip">
          Pendientes ahora:{' '}
          <strong>{jobs.groups.filter((group) => group.state !== 'rejected').reduce((sum, group) => sum + group.due, 0)}</strong>
        </li>
      </ul>
      {jobs.errors.length > 0 && (
        <details className="jobs-errors">
          <summary className="muted">Últimos errores ({jobs.errors.length})</summary>
          <ul>
            {jobs.errors.map((error) => (
              <li key={`${error.network}:${error.kind}:${error.key}`}>
                {networkById(error.network)?.name ?? error.network} · {error.key}: {error.last_error} ({error.fails}{' '}
                {error.fails === 1 ? 'fallo' : 'fallos'}, {formatRelative(error.last_run)})
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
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
    <form className="archive-add" onSubmit={submit}>
      <Icon name="plus" size={16} />
      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="@canal o enlace t.me para añadir al índice"
        required
      />
      <button type="submit" className="primary-button">
        Añadir
      </button>
      {error && <span className="error-text">{error}</span>}
    </form>
  )
}

const IndexTable = ({ targets, onChange }: { targets: Target[]; onChange: () => void }) => {
  const telegram = networkById('telegram')
  const remove = async (target: Target) => {
    await apiSend('DELETE', `/api/jobs/targets?network=telegram&kind=${target.kind}&key=${encodeURIComponent(target.key)}`)
    onChange()
  }
  if (!targets.length) return <p className="empty">Todavía no hay canales: añade uno y el índice crecerá con los que mencione.</p>
  return (
    <div className="table-scroll">
      <table className="jobs-table">
        <thead>
          <tr>
            <th>Canal</th>
            <th>Estado</th>
            <th>Suscriptores</th>
            <th>Historia leída</th>
            <th>Origen</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {targets.map((target) => (
            <tr key={target.key} className={target.state === 'rejected' ? 'muted' : undefined}>
              <td>
                <Link to={`/telegram/@${target.key}`}>
                  {telegram && <NetworkMark network={telegram} size={14} />} @{target.key}
                </Link>
              </td>
              <td title={target.last_error ?? undefined}>
                {STATE_LABEL[target.state]}
                {target.state === 'rejected' && target.note ? ` · ${target.note}` : ''}
                {target.last_error ? ' · con errores' : ''}
              </td>
              <td>{target.size != null ? formatCount(target.size) : '—'}</td>
              <td>{target.cursor.pages ? `${target.cursor.pages} páginas` : '—'}</td>
              <td className="muted">{target.state === 'rejected' ? '' : target.note}</td>
              <td>
                <button type="button" className="text-button" onClick={() => void remove(target)} title="Quitar del índice">
                  Quitar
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
  return (
    <div className="archive">
      <p className="muted">
        <Link to="/archivo">← Archivo</Link>
      </p>
      <header className="page-header">
        <h1>Índice y trabajos</h1>
      </header>
      <Async state={jobs} rows={3}>
        {(data) => (
          <>
            <Summary jobs={data} />
            <h2 className="subsection-title">Índice de Telegram</h2>
            <p className="muted">
              Canales públicos que se leen solos (también su historia: unas 10 páginas) para buscar en ellos desde el Archivo sin decir el
              canal. Crece con los canales que mencionan, si tienen al menos {formatCount(data.settings.telegramMinSubscribers)}{' '}
              suscriptores, hasta {data.settings.telegramIndexMax}.
            </p>
            <AddChannel onAdded={reload} />
            <IndexTable targets={data.telegram_index} onChange={reload} />
          </>
        )}
      </Async>
      <JsonLinks paths={[JOBS_PATH]} />
    </div>
  )
}
