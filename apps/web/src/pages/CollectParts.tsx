import { useState, type CSSProperties } from 'react'
import { ConfirmDialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { NetworkMark } from '../components/NetworkMark'
import { apiSend } from '../lib/api'
import { collectApi, stateTag, targetName, type Target } from '../lib/collect'
import { formatCount } from '../lib/format'
import { networkById, NETWORKS } from '../networks'

// A job's network mark and name.
export const TargetName = ({ target, sub }: { target: Pick<Target, 'network' | 'name' | 'kind' | 'key'>; sub?: string }) => {
  const network = networkById(target.network)
  return (
    <span className="collect-name">
      {network && <NetworkMark network={network} size={18} />}
      <span>
        <strong>{targetName(target)}</strong>
        {sub && <small className="muted">{sub}</small>}
      </span>
    </span>
  )
}

export const StateTag = ({ target }: { target: Pick<Target, 'state' | 'last_error'> }) => {
  const tag = stateTag(target)
  return (
    <span className={`account-badge ${tag.tone}`} title={target.last_error ?? undefined}>
      {tag.label}
    </span>
  )
}

// Run now, pause or resume, and remove (when it isn't followed: that goes by unfollowing).
export const TargetActions = ({ target, onChange }: { target: Target; onChange: () => void }) => {
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const act = async (method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown) => {
    setBusy(true)
    try {
      await apiSend(method, path, body)
    } finally {
      setBusy(false)
      onChange()
    }
  }
  const paused = target.state === 'paused'
  return (
    <span className="collect-actions">
      {target.state !== 'rejected' && (
        <button
          type="button"
          className="icon-button"
          disabled={busy}
          title="Ejecutar ahora"
          aria-label="Ejecutar ahora"
          onClick={() => void act('POST', `${collectApi.target(target.id)}/run`)}
        >
          <Icon name="refresh" size={16} />
        </button>
      )}
      {target.state !== 'rejected' && target.state !== 'pending' && (
        <button
          type="button"
          className="icon-button"
          disabled={busy}
          title={paused ? 'Reanudar' : 'Pausar'}
          aria-label={paused ? 'Reanudar' : 'Pausar'}
          onClick={() => void act('PATCH', collectApi.target(target.id), { state: paused ? 'active' : 'paused' })}
        >
          <Icon name={paused ? 'play' : 'pause'} size={16} />
        </button>
      )}
      {target.source !== 'follow' && (
        <>
          <button
            type="button"
            className="icon-button"
            disabled={busy}
            title="Quitar"
            aria-label="Quitar"
            onClick={() => setConfirming(true)}
          >
            <Icon name="close" size={16} />
          </button>
          <ConfirmDialog
            open={confirming}
            title={`¿Quitar ${targetName(target)}?`}
            confirmLabel="Quitar"
            danger
            onConfirm={() => void act('DELETE', collectApi.target(target.id))}
            onCancel={() => setConfirming(false)}
          />
        </>
      )}
    </span>
  )
}

// Chips to choose a network (or all), among `ids`.
export const NetworkChips = ({ ids, value, onChange }: { ids: string[]; value: string | null; onChange: (id: string | null) => void }) => (
  <div className="filter-options" role="tablist" aria-label="Red">
    <button
      type="button"
      role="tab"
      aria-selected={!value}
      className={!value ? 'filter-option active' : 'filter-option'}
      onClick={() => onChange(null)}
    >
      Todas
    </button>
    {NETWORKS.filter((network) => ids.includes(network.id)).map((network) => (
      <button
        key={network.id}
        type="button"
        role="tab"
        aria-selected={value === network.id}
        className={value === network.id ? 'filter-option active' : 'filter-option'}
        onClick={() => onChange(value === network.id ? null : network.id)}
      >
        <NetworkMark network={network} size={16} /> {network.name}
      </button>
    ))}
  </div>
)

const DAY = new Intl.DateTimeFormat('es', { weekday: 'short', day: 'numeric' })

// Posts per day as bars (the last days, today last), with the total in the title.
export const DayBars = ({ days, title }: { days: { day: string; posts: number }[]; title: string }) => {
  const top = Math.max(1, ...days.map((day) => day.posts))
  return (
    <section className="archive-block">
      <h2 className="archive-block-title">
        <Icon name="layers" size={18} /> {title}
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
