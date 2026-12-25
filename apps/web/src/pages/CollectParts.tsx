import { useState } from 'react'
import { ConfirmDialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { NetworkMark } from '../components/NetworkMark'
import { apiSend } from '../lib/api'
import { collectApi, stateTag, targetName, type Target } from '../lib/collect'
import { networkById, NETWORKS } from '../networks'
import { t } from '../lib/i18n'
import { may } from '../lib/access'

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
  if (!may('collect.manage')) return null
  return (
    <span className="collect-actions">
      {target.state !== 'rejected' && (
        <button
          type="button"
          className="icon-button"
          disabled={busy}
          title={t('collectPage.runNow')}
          aria-label={t('collectPage.runNow')}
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
          title={paused ? t('collectPage.resume') : t('collectPage.pause')}
          aria-label={paused ? t('collectPage.resume') : t('collectPage.pause')}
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
            title={t('collectPage.remove')}
            aria-label={t('collectPage.remove')}
            onClick={() => setConfirming(true)}
          >
            <Icon name="close" size={16} />
          </button>
          <ConfirmDialog
            open={confirming}
            title={t('collectPage.removeConfirm', { name: targetName(target) })}
            confirmLabel={t('collectPage.remove')}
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
  <div className="filter-options" role="tablist" aria-label={t('collectPage.network')}>
    <button
      type="button"
      role="tab"
      aria-selected={!value}
      className={!value ? 'filter-option active' : 'filter-option'}
      onClick={() => onChange(null)}
    >
      {t('collectPage.all')}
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
