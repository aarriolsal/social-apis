import { useState, type CSSProperties } from 'react'
import { Icon } from '../components/Icons'
import { JsonLinks } from '../components/JsonLinks'
import { NetworkMark } from '../components/NetworkMark'
import { Async } from '../components/States'
import { Tabs } from '../components/Tabs'
import { apiSend, invalidate, useApi } from '../lib/api'
import { collectApi, JOBS_PATH, kindLabel, type Jobs } from '../lib/collect'
import { formatCount, formatRelative } from '../lib/format'
import { useTab, type Tab } from '../lib/useTab'
import { networkById } from '../networks'
import { ActivityTab } from './CollectActivity'
import { TargetName } from './CollectParts'
import { SchedulesTab } from './CollectSchedules'
import { SettingsTab } from './CollectSettings'
import { FollowedTab, IndexTab } from './CollectTargets'

type CollectTab = 'summary' | 'schedules' | 'follows' | 'index' | 'activity' | 'settings'

const TABS: Tab<CollectTab>[] = [
  { id: 'summary', label: 'Resumen' },
  { id: 'schedules', label: 'Programadas' },
  { id: 'follows', label: 'Seguidos' },
  { id: 'index', label: 'Índice' },
  { id: 'activity', label: 'Actividad' },
  { id: 'settings', label: 'Ajustes' },
]

const DAY = new Intl.DateTimeFormat('es', { weekday: 'short', day: 'numeric' })

// Posts kept per day, the last two weeks.
const Days = ({ days }: { days: Jobs['days'] }) => {
  const top = Math.max(1, ...days.map((day) => day.posts))
  return (
    <section className="archive-block">
      <h2 className="archive-block-title">
        <Icon name="layers" size={18} /> Publicaciones guardadas
        <span className="archive-count">{formatCount(days.reduce((sum, day) => sum + day.posts, 0))}</span>
      </h2>
      <ol className="collect-chart">
        {days.map((day, index) => {
          const label = DAY.format(new Date(`${day.day}T12:00:00`))
          return (
            <li key={day.day} title={`${label}: ${day.posts}`}>
              <span className="collect-bar-value">{day.posts ? formatCount(day.posts) : ''}</span>
              <span className="collect-bar" style={{ '--share': day.posts / top } as CSSProperties} />
              <span className={index === days.length - 1 ? 'collect-bar-day today' : 'collect-bar-day'}>{label}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

const Summary = ({ jobs, onOpen }: { jobs: Jobs; onOpen: (tab: CollectTab) => void }) => {
  const live = jobs.groups.filter((group) => group.state !== 'rejected')
  const networks = [...new Set(live.map((group) => group.network))]
  return (
    <>
      <Days days={jobs.days} />

      {networks.length > 0 && (
        <section className="archive-block">
          <h2 className="archive-block-title">Por red</h2>
          <div className="archive-networks">
            {networks.map((id) => {
              const network = networkById(id)
              if (!network) return null
              const groups = live.filter((group) => group.network === id)
              const lastOk = groups
                .map((group) => group.last_ok)
                .filter(Boolean)
                .sort()
                .at(-1)
              const due = groups.reduce((sum, group) => sum + group.due, 0)
              return (
                <div key={id} className="archive-network static" style={{ '--network': network.color } as CSSProperties}>
                  <span className="archive-network-head">
                    <NetworkMark network={network} size={20} />
                    {network.name}
                  </span>
                  <strong>{groups.reduce((sum, group) => sum + group.targets, 0)}</strong>
                  <small className="muted">
                    {lastOk ? formatRelative(lastOk) : '—'}
                    {due > 0 && ` · ${due} pendientes`}
                  </small>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {jobs.next.length > 0 && (
        <section className="archive-block">
          <h2 className="archive-block-title">
            <Icon name="clock" size={18} /> Lo siguiente
          </h2>
          <ul className="collect-runs">
            {jobs.next.map((target) => (
              <li key={target.id}>
                <span className="collect-dot ok" />
                <TargetName target={target} sub={kindLabel(target.kind)} />
                <span className="collect-run-error" />
                <time className="muted" dateTime={target.next_run}>
                  {new Date(target.next_run) <= new Date() ? 'ahora' : formatRelative(target.next_run)}
                </time>
              </li>
            ))}
          </ul>
        </section>
      )}

      {jobs.errors.length > 0 && (
        <section className="archive-block">
          <h2 className="archive-block-title">
            Errores <span className="archive-count">{jobs.errors.length}</span>
            <button type="button" className="text-button collect-more" onClick={() => onOpen('activity')}>
              Actividad
            </button>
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

// /recoleccion: what the server collects on its own (followed items, the collections set
// up here, the Telegram index), how it goes and its settings.
export const CollectPage = () => {
  const [tab, setTab] = useTab(TABS)
  const [round, setRound] = useState(0)
  const jobs = useApi<Jobs>(collectApi.summary(), round)
  // Answers are cached by path: drop them so everything is read again.
  const reload = () => {
    invalidate(JOBS_PATH)
    setRound((value) => value + 1)
  }
  const settings = jobs.status === 'success' ? jobs.data.settings : null
  const togglePause = async () => {
    if (!settings) return
    await apiSend('PUT', collectApi.settings(), { paused: !settings.paused })
    reload()
  }

  const status = !settings
    ? null
    : !settings.enabled
      ? { label: 'Apagada', tone: 'outline' }
      : settings.paused
        ? { label: 'En pausa', tone: 'warn' }
        : { label: 'Activa', tone: 'ok' }
  const count = (filter: (group: Jobs['groups'][number]) => boolean) =>
    jobs.status === 'success'
      ? jobs.data.groups.filter((group) => group.state !== 'rejected' && filter(group)).reduce((sum, group) => sum + group.targets, 0)
      : 0

  return (
    <div className="profile-page collect-page wide">
      <header className="archive-hero">
        <div className="archive-hero-top">
          <h1>Recolección {status && <span className={`account-badge ${status.tone}`}>{status.label}</span>}</h1>
          {settings?.enabled && (
            <button type="button" className="secondary-button" onClick={() => void togglePause()}>
              <Icon name={settings.paused ? 'play' : 'pause'} size={16} /> {settings.paused ? 'Reanudar' : 'Pausar'}
            </button>
          )}
        </div>
        {jobs.status === 'success' && (
          <ul className="archive-figures">
            <li>
              <strong>{count((group) => group.source === 'schedule')}</strong> programadas
            </li>
            <li>
              <strong>{count((group) => group.source === 'follow')}</strong> seguidos
            </li>
            <li>
              <strong>{count((group) => group.source === 'seed' || group.source === 'discovered')}</strong> en el índice
            </li>
            <li>
              <strong>{jobs.data.groups.filter((group) => group.state !== 'rejected').reduce((sum, group) => sum + group.due, 0)}</strong>{' '}
              pendientes
            </li>
            <li>
              <strong>{formatCount(jobs.data.today.posts)}</strong> posts hoy
            </li>
            <li>
              <strong>{jobs.data.today.runs}</strong> ejecuciones hoy
              {jobs.data.today.failed > 0 && <span className="account-badge warn">{jobs.data.today.failed} con error</span>}
            </li>
          </ul>
        )}
      </header>

      <Tabs tabs={TABS} current={tab} onSelect={setTab} />

      <div className="profile-tab">
        {tab === 'summary' && (
          <Async state={jobs} rows={4}>
            {(data) => <Summary jobs={data} onOpen={setTab} />}
          </Async>
        )}
        {tab === 'schedules' && <SchedulesTab round={round} onChange={reload} />}
        {tab === 'follows' && <FollowedTab round={round} onChange={reload} />}
        {tab === 'index' && settings && <IndexTab round={round} onChange={reload} settings={settings} />}
        {tab === 'activity' && <ActivityTab round={round} />}
        {tab === 'settings' && <SettingsTab round={round} onChange={reload} />}
      </div>
      <JsonLinks paths={[collectApi.summary(), collectApi.collectors(), collectApi.runs({})]} />
    </div>
  )
}
