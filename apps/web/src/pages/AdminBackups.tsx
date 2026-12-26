// The database's copies: making one, downloading or deleting each (restoring is done by hand,
// on the server).
import { useState } from 'react'
import { ConfirmDialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { Empty } from '../components/States'
import { adminApi, type AdminDatabase, type Backup } from '../lib/admin'
import { apiSend, type ApiError } from '../lib/api'
import { formatBytes, formatDate, formatRelative } from '../lib/format'
import { t } from '../lib/i18n'
import { may } from '../lib/access'

const LABELS: Record<string, string> = {
  daily: t('admin.db.labels.daily'),
  manual: t('admin.db.labels.manual'),
}
// Why a copy was made: by day, by hand, or before deleting something.
const labelOf = (label: string) => LABELS[label] ?? (label.startsWith('before-') ? t('admin.db.labels.before') : label)

// A copy: when and why it was made, its size, downloading it and (who may) deleting it.
const BackupRow = ({ backup, onRemove }: { backup: Backup; onRemove: () => void }) => (
  <li>
    <span className="admin-backup-what">
      <strong>
        <time dateTime={backup.created_at} title={formatDate(backup.created_at)}>
          {formatDate(backup.created_at)}
        </time>
      </strong>
      <small className="muted">
        {labelOf(backup.label)} · {formatBytes(backup.bytes)} · {formatRelative(backup.created_at)}
      </small>
    </span>
    <a className="secondary-button" href={adminApi.backup(backup.name)} download={backup.name}>
      {t('admin.db.download')}
    </a>
    {may('admin.database.destructive') && (
      <button
        type="button"
        className="icon-button"
        aria-label={t('admin.db.deleteBackup')}
        title={t('admin.db.deleteBackup')}
        onClick={onRemove}
      >
        <Icon name="close" size={16} />
      </button>
    )}
  </li>
)

export const Backups = ({ data, onChange }: { data: AdminDatabase; onChange: () => void }) => {
  const [making, setMaking] = useState(false)
  const [removing, setRemoving] = useState<Backup | null>(null)
  const [error, setError] = useState<string | null>(null)
  const make = () => {
    setMaking(true)
    setError(null)
    apiSend('POST', adminApi.backups())
      .then(onChange)
      .catch((caught: ApiError) => setError(caught.message))
      .finally(() => setMaking(false))
  }
  return (
    <section className="admin-card">
      <header>
        <h2>{t('admin.db.backups')}</h2>
        {data.backups_available && (
          <button type="button" className="secondary-button" disabled={making} onClick={make}>
            <Icon name="download" size={16} /> {making ? t('admin.db.backingUp') : t('admin.db.backupNow')}
          </button>
        )}
      </header>
      <p className="muted">{data.backups_available ? t('admin.db.backupsIntro') : t('admin.db.noBackups')}</p>
      {data.backups_error && (
        <p className="admin-error" role="alert">
          {t('admin.db.backupsError', { error: data.backups_error })}
        </p>
      )}
      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      {data.backups.length ? (
        <ul className="admin-backups">
          {data.backups.map((backup) => (
            <BackupRow key={backup.name} backup={backup} onRemove={() => setRemoving(backup)} />
          ))}
        </ul>
      ) : (
        data.backups_available && !data.backups_error && <Empty>{t('admin.db.noBackupsYet')}</Empty>
      )}
      {data.backups.length > 0 && <p className="hint admin-restore-hint">{t('admin.db.restoreHint')}</p>}
      <ConfirmDialog
        open={removing !== null}
        title={t('admin.db.deleteBackupTitle')}
        confirmLabel={t('admin.db.deleteBackup')}
        danger
        onConfirm={() =>
          removing &&
          void apiSend('DELETE', adminApi.backup(removing.name))
            .catch((caught: ApiError) => setError(caught.message))
            .finally(onChange)
        }
        onCancel={() => setRemoving(null)}
      >
        <p>{removing && t('admin.db.deleteBackupHint', { date: formatDate(removing.created_at) })}</p>
      </ConfirmDialog>
    </section>
  )
}
