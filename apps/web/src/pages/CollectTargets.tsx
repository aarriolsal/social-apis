import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Icon } from '../components/Icons'
import { profilePath } from '../components/library/accounts'
import { Async } from '../components/States'
import { apiSend, useApi } from '../lib/api'
import { collectApi, formatInterval, kindLabel, type JobSettings, type Target } from '../lib/collect'
import { formatCount, formatRelative } from '../lib/format'
import { NetworkChips, StateTag, TargetActions, TargetName } from './CollectParts'

const Empty = () => (
  <div className="archive-empty">
    <Icon name="search" size={28} />
  </div>
)

// What users follow and the worker keeps up to date, by network.
export const FollowedTab = ({ round, onChange }: { round: number; onChange: () => void }) => {
  const targets = useApi<{ targets: Target[] }>(collectApi.targets('follow'), round)
  const [network, setNetwork] = useState<string | null>(null)
  return (
    <Async state={targets} rows={4}>
      {(data) => {
        const shown = data.targets.filter((target) => !network || target.network === network)
        return (
          <>
            <NetworkChips ids={[...new Set(data.targets.map((target) => target.network))]} value={network} onChange={setNetwork} />
            {shown.length ? (
              <div className="table-scroll">
                <table className="profile-networks collect-table">
                  <thead>
                    <tr>
                      <th>Seguido</th>
                      <th>Estado</th>
                      <th>Cada</th>
                      <th>Última</th>
                      <th>Próxima</th>
                      <th>Trajo</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((target) => {
                      const path = target.kind === 'profile' ? profilePath(target.network, target.key) : null
                      const name = <TargetName target={target} sub={kindLabel(target.kind)} />
                      return (
                        <tr key={target.id}>
                          <td>{path ? <Link to={path}>{name}</Link> : name}</td>
                          <td>
                            <StateTag target={target} />
                          </td>
                          <td>{formatInterval(target.interval_minutes)}</td>
                          <td>{target.last_ok ? formatRelative(target.last_ok) : '—'}</td>
                          <td>{target.state === 'paused' ? '—' : formatRelative(target.next_run)}</td>
                          <td>{target.last_posts != null ? formatCount(target.last_posts) : '—'}</td>
                          <td>
                            <TargetActions target={target} onChange={onChange} />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty />
            )}
          </>
        )
      }}
    </Async>
  )
}

const AddChannel = ({ onAdded }: { onAdded: () => void }) => {
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    try {
      await apiSend('POST', `${collectApi.summary()}/targets`, { key: value })
      setValue('')
      onAdded()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }
  return (
    <>
      <form className="archive-query index-add" onSubmit={(event) => void submit(event)}>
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

// The Telegram index: public channels read regularly (and their history), so the Archive
// can search them without naming the channel. Grows with the channels they mention.
export const IndexTab = ({ round, onChange, settings }: { round: number; onChange: () => void; settings: JobSettings }) => {
  const targets = useApi<{ targets: Target[] }>(collectApi.targets('index'), round)
  return (
    <Async state={targets} rows={4}>
      {(data) => {
        const live = data.targets.filter((target) => target.state !== 'rejected')
        const rejected = data.targets.filter((target) => target.state === 'rejected')
        return (
          <>
            <div className="collect-toolbar">
              <ul className="archive-figures">
                <li>
                  <strong>
                    {live.length} / {settings.telegramIndexMax}
                  </strong>{' '}
                  canales
                </li>
                <li>
                  <strong>{live.filter((target) => target.state === 'pending').length}</strong> por comprobar
                </li>
                <li>
                  <strong>{rejected.length}</strong> descartados
                </li>
              </ul>
            </div>
            <AddChannel onAdded={onChange} />
            {data.targets.length ? (
              <div className="table-scroll">
                <table className="profile-networks collect-table">
                  <thead>
                    <tr>
                      <th>Canal</th>
                      <th>Estado</th>
                      <th>Suscriptores</th>
                      <th>Páginas leídas</th>
                      <th>Última</th>
                      <th>Origen</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {[...live, ...rejected].map((target) => (
                      <tr key={target.id} className={target.state === 'rejected' ? 'muted' : undefined}>
                        <td>
                          <Link to={`/telegram/@${target.key}`}>
                            <TargetName target={target} />
                          </Link>
                        </td>
                        <td title={target.state === 'rejected' ? (target.note ?? undefined) : undefined}>
                          <StateTag target={target} />
                        </td>
                        <td>{target.size != null ? formatCount(target.size) : '—'}</td>
                        <td>{target.cursor.pages ?? '—'}</td>
                        <td>{target.last_ok ? formatRelative(target.last_ok) : '—'}</td>
                        <td className="muted">{target.note}</td>
                        <td>
                          <TargetActions target={target} onChange={onChange} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty />
            )}
          </>
        )
      }}
    </Async>
  )
}
