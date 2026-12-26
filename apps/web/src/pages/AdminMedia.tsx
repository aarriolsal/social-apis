import { useState, type ReactNode } from 'react'
import { Checkbox } from '../components/Checkbox'
import { ConfirmDialog } from '../components/Dialog'
import { Async } from '../components/States'
import { Switch } from '../components/Switch'
import { adminApi, type AdminMedia, type MediaSettings } from '../lib/admin'
import { apiGet, apiSend, invalidate, useApi, type ApiError } from '../lib/api'
import { may } from '../lib/access'
import { formatBytes, formatFullCount } from '../lib/format'
import { t } from '../lib/i18n'
import { networkById } from '../networks'

const nameOf = (id: string) => networkById(id)?.name ?? id

type Change = (next: Partial<MediaSettings>) => void
type Usage = NonNullable<AdminMedia['usage']>

// A setting: its name and what it does, and the control that changes it.
const SettingRow = ({ title, hint, children }: { title: string; hint: string; children: ReactNode }) => (
  <div className="settings-row">
    <div className="settings-text">
      <strong>{title}</strong>
      <small className="muted">{hint}</small>
    </div>
    {children}
  </div>
)

// Which networks' photos and videos are copied (all of them: null, so new ones join too).
const NetworkChoice = ({ all, chosen, change }: { all: string[]; chosen: string[]; change: Change }) => (
  <div className="admin-media-networks">
    {all.map((id) => (
      <Checkbox
        key={id}
        checked={chosen.includes(id)}
        onChange={() => {
          const next = chosen.includes(id) ? chosen.filter((each) => each !== id) : [...chosen, id]
          change({ networks: next.length === all.length ? null : next })
        }}
      >
        {nameOf(id)}
      </Checkbox>
    ))}
  </div>
)

// The room for all the copies (in GB) and for each file (in MB), saved on leaving the field.
const Limits = ({ settings, change }: { settings: MediaSettings; change: Change }) => (
  <span className="admin-purge">
    <input
      key={`total-${settings.max_total_mb}`}
      className="admin-input"
      type="number"
      min={0.1}
      max={1000}
      step={0.1}
      defaultValue={Math.round((settings.max_total_mb / 1024) * 10) / 10}
      aria-label={t('admin.media.total')}
      onBlur={(event) => {
        const mb = Math.round(Number(event.target.value) * 1024)
        if (mb && mb !== settings.max_total_mb) change({ max_total_mb: Math.min(1_000_000, Math.max(100, mb)) })
      }}
    />
    <span className="muted">{t('admin.media.total')}</span>
    <input
      key={`file-${settings.max_file_mb}`}
      className="admin-input"
      type="number"
      min={1}
      max={500}
      defaultValue={settings.max_file_mb}
      aria-label={t('admin.media.file')}
      onBlur={(event) => {
        const mb = Math.round(Number(event.target.value))
        if (mb && mb !== settings.max_file_mb) change({ max_file_mb: Math.min(500, Math.max(1, mb)) })
      }}
    />
    <span className="muted">{t('admin.media.file')}</span>
  </span>
)

// How much is copied, how full the room is, and by network.
const MediaUsage = ({ usage, settings }: { usage: Usage; settings: MediaSettings }) => {
  const used = settings.max_total_mb ? Math.min(100, Math.round((usage.bytes / (settings.max_total_mb * 1024 * 1024)) * 100)) : 0
  return (
    <div className="admin-media-usage">
      <p>
        {t('admin.media.usage', {
          count: usage.saved,
          files: formatFullCount(usage.saved),
          size: formatBytes(usage.bytes),
          room: formatBytes(settings.max_total_mb * 1024 * 1024),
        })}
      </p>
      <div
        className="admin-media-bar"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={used}
        aria-label={t('admin.media.title')}
      >
        <span style={{ width: `${used}%` }} />
      </div>
      {Object.keys(usage.networks).length > 0 && (
        <table className="admin-table">
          <thead>
            <tr>
              <th>{t('admin.media.network')}</th>
              <th>{t('admin.media.saved')}</th>
              <th>{t('admin.size')}</th>
              <th>{t('admin.media.failed')}</th>
              <th>{t('admin.media.skipped')}</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(usage.networks).map(([id, entry]) => (
              <tr key={id}>
                <td>{nameOf(id)}</td>
                <td>{formatFullCount(entry.saved)}</td>
                <td>{formatBytes(entry.bytes)}</td>
                <td>{formatFullCount(entry.failed)}</td>
                <td>{formatFullCount(entry.skipped)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

// Deleting every copy (for whoever may do destructive things), after asking.
const EmptyMedia = ({ onEmptied, onError }: { onEmptied: () => void; onError: (message: string) => void }) => {
  const [emptying, setEmptying] = useState(false)
  if (!may('admin.database.destructive')) return null
  return (
    <>
      <SettingRow title={t('admin.media.empty')} hint={t('admin.media.emptyHint')}>
        <button type="button" className="secondary-button danger" onClick={() => setEmptying(true)}>
          {t('admin.media.empty')}
        </button>
      </SettingRow>
      <ConfirmDialog
        open={emptying}
        title={t('admin.media.emptyTitle')}
        confirmLabel={t('admin.media.empty')}
        danger
        onConfirm={() =>
          void apiSend('POST', adminApi.emptyMedia())
            .then(onEmptied)
            .catch((caught: ApiError) => onError(caught.message))
        }
        onCancel={() => setEmptying(false)}
      >
        <p>{t('admin.media.emptyHint')}</p>
      </ConfirmDialog>
    </>
  )
}

// «Fotos y vídeos del archivo» of «Base de datos»: off until turned on; then the worker keeps a
// copy of what was kept (within the room and size given), and the app shows it when the
// network's link stops working.
export const MediaArchiveSection = () => {
  const first = useApi<AdminMedia>(adminApi.media())
  const [fresh, setFresh] = useState<AdminMedia | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reload = () => {
    invalidate(adminApi.media())
    void apiGet<AdminMedia>(adminApi.media())
      .then(setFresh)
      .catch(() => undefined)
  }
  const change: Change = (next) =>
    void apiSend('PUT', adminApi.media(), next).then(
      () => {
        setError(null)
        reload()
      },
      (caught: ApiError) => setError(caught.message),
    )
  return (
    <section className="admin-card">
      <header>
        <h2>{t('admin.media.title')}</h2>
      </header>
      <Async state={first} rows={2}>
        {(loaded) => {
          const data = fresh ?? loaded
          if (!data.available || !data.settings || !data.usage) return <p className="muted">{t('admin.media.unavailable')}</p>
          const { settings, usage } = data
          const all = data.networks ?? []
          return (
            <>
              <SettingRow title={t('admin.media.enabled')} hint={t('admin.media.enabledHint')}>
                <Switch
                  checked={settings.enabled}
                  onChange={() => change({ enabled: !settings.enabled })}
                  label={t('admin.media.enabled')}
                />
              </SettingRow>
              <SettingRow title={t('admin.media.networks')} hint={t('admin.media.networksHint')}>
                <NetworkChoice all={all} chosen={settings.networks ?? all} change={change} />
              </SettingRow>
              <SettingRow title={t('admin.media.videos')} hint={t('admin.media.videosHint')}>
                <Switch checked={settings.videos} onChange={() => change({ videos: !settings.videos })} label={t('admin.media.videos')} />
              </SettingRow>
              <SettingRow title={t('admin.media.limits')} hint={t('admin.media.limitsHint')}>
                <Limits settings={settings} change={change} />
              </SettingRow>
              <MediaUsage usage={usage} settings={settings} />
              {error && (
                <p className="admin-error" role="alert">
                  {error}
                </p>
              )}
              <EmptyMedia onEmptied={reload} onError={setError} />
            </>
          )
        }}
      </Async>
    </section>
  )
}
