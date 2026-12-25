import { useState, type ReactNode } from 'react'
import { Checkbox } from '../components/Checkbox'
import { ConfirmDialog, Dialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { Async, Empty } from '../components/States'
import { ADMIN_PATH, adminApi, type AdminDatabase, type AdminTable, type Backup } from '../lib/admin'
import { apiGet, apiSend, invalidate, useApi, type ApiError } from '../lib/api'
import { formatBytes, formatDate, formatFullCount, formatRelative } from '../lib/format'
import { t } from '../lib/i18n'
import { may } from '../lib/access'
import { MediaArchiveSection } from './AdminMedia'

// What deletes something: says what goes, asks to type a word when it's big, and makes a copy
// first (unless unticked). `run` gets whether to skip the copy.
type Danger = {
  title: string
  body: ReactNode
  // To type before it can go ahead (a table's or the database's name).
  word?: string
  label: string
  run: (withoutBackup: boolean) => Promise<unknown>
}

const DangerDialog = ({
  danger,
  backups,
  onClose,
  onDone,
}: {
  danger: Danger
  backups: boolean
  onClose: () => void
  onDone: () => void
}) => {
  const [typed, setTyped] = useState('')
  const [backup, setBackup] = useState(backups)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = !danger.word || typed === danger.word

  const go = () => {
    setPending(true)
    setError(null)
    danger
      .run(!backup)
      .then(() => {
        onDone()
        onClose()
      })
      .catch((caught: ApiError) => setError(caught.message))
      .finally(() => setPending(false))
  }

  return (
    <Dialog
      open
      onClose={pending ? () => undefined : onClose}
      title={danger.title}
      size="small"
      footer={
        <>
          <button type="button" className="secondary-button" disabled={pending} onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="button" className="primary-button danger" disabled={!ready || pending} onClick={go}>
            {pending ? (backup ? t('admin.db.backingUp') : t('admin.db.working')) : danger.label}
          </button>
        </>
      }
    >
      <div className="admin-danger">
        {danger.body}
        <Checkbox checked={backup} onChange={() => setBackup(!backup)}>
          {backups ? t('admin.db.backupFirst') : t('admin.db.noBackups')}
        </Checkbox>
        {!backup && backups && <p className="admin-error">{t('admin.db.withoutBackupWarning')}</p>}
        {danger.word && (
          <label className="admin-confirm">
            <span>{t('admin.db.typeToConfirm', { word: danger.word })}</span>
            <input
              className="admin-input"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        )}
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  )
}

const LABELS: Record<string, string> = {
  daily: t('admin.db.labels.daily'),
  manual: t('admin.db.labels.manual'),
}
// Why a copy was made: by day, by hand, or before deleting something.
const labelOf = (label: string) => LABELS[label] ?? (label.startsWith('before-') ? t('admin.db.labels.before') : label)

const Backups = ({ data, onChange }: { data: AdminDatabase; onChange: () => void }) => {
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
            <li key={backup.name}>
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
                  onClick={() => setRemoving(backup)}
                >
                  <Icon name="close" size={16} />
                </button>
              )}
            </li>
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

const Tables = ({ data, onDanger }: { data: AdminDatabase; onDanger: (danger: Danger) => void }) => {
  const emptyTable = (table: AdminTable) =>
    onDanger({
      title: t('admin.db.emptyTitle', { name: table.name }),
      label: t('admin.db.empty'),
      word: table.name,
      body: (
        <>
          <p>{t('admin.db.emptyHint', { count: table.rows, rows: formatFullCount(table.rows) })}</p>
          {table.cascades.length > 0 && <p className="admin-error">{t('admin.db.cascades', { tables: table.cascades.join(', ') })}</p>}
        </>
      ),
      run: (withoutBackup) => apiSend('POST', adminApi.emptyTable(table.name), { confirm: table.name, without_backup: withoutBackup }),
    })
  return (
    <section className="admin-card">
      <header>
        <h2>{t('admin.db.tables')}</h2>
      </header>
      <table className="admin-tables">
        <thead>
          <tr>
            <th>{t('admin.db.table')}</th>
            <th>{t('admin.db.rows')}</th>
            <th>{t('admin.size')}</th>
            <th>
              <span className="visually-hidden">{t('admin.db.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {data.tables.map((table) => (
            <tr key={table.name}>
              <td>
                <code>{table.name}</code>
              </td>
              <td>
                {table.approximate ? '≈ ' : ''}
                {formatFullCount(table.rows)}
              </td>
              <td>{formatBytes(table.bytes)}</td>
              <td>
                {table.emptiable && may('admin.database.destructive') ? (
                  <button type="button" className="link-button danger" disabled={!table.rows} onClick={() => emptyTable(table)}>
                    {t('admin.db.empty')}
                  </button>
                ) : (
                  !table.emptiable && (
                    <span className="muted" title={t('admin.db.keptHint')}>
                      {t('admin.db.kept')}
                    </span>
                  )
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

const Row = ({ title, note, children }: { title: string; note: string; children: ReactNode }) => (
  <div className="settings-row">
    <div className="settings-text">
      <strong>{title}</strong>
      <small className="muted">{note}</small>
    </div>
    {children}
  </div>
)

const Maintenance = ({ data, onDanger, onChange }: { data: AdminDatabase; onDanger: (danger: Danger) => void; onChange: () => void }) => {
  const [days, setDays] = useState(365)
  const [vacuuming, setVacuuming] = useState(false)
  const vacuum = () => {
    setVacuuming(true)
    apiSend('POST', adminApi.vacuum())
      .catch(() => undefined)
      .finally(() => {
        setVacuuming(false)
        onChange()
      })
  }
  return (
    <section className="admin-card admin-maintenance">
      <header>
        <h2>{t('admin.db.maintenance')}</h2>
      </header>
      <Row title={t('admin.db.vacuum')} note={t('admin.db.vacuumHint')}>
        <button type="button" className="secondary-button" disabled={vacuuming} onClick={vacuum}>
          {vacuuming ? t('admin.db.working') : t('admin.db.vacuumButton')}
        </button>
      </Row>
      {may('admin.database.destructive') && (
        <>
          <Row title={t('admin.db.purge')} note={t('admin.db.purgeHint')}>
            <span className="admin-purge">
              <input
                className="admin-input"
                type="number"
                min={1}
                max={3650}
                value={days}
                aria-label={t('admin.db.days')}
                onChange={(event) => setDays(Math.max(1, Math.min(3650, Math.round(Number(event.target.value)) || 1)))}
              />
              <span className="muted">{t('admin.db.days')}</span>
              <button
                type="button"
                className="secondary-button danger"
                onClick={() =>
                  onDanger({
                    title: t('admin.db.purgeTitle', { count: days }),
                    label: t('admin.db.purgeButton'),
                    body: <p>{t('admin.db.purgeConfirm', { count: days })}</p>,
                    run: (withoutBackup) => apiSend('POST', adminApi.purge(), { days, without_backup: withoutBackup }),
                  })
                }
              >
                {t('admin.db.purgeButton')}
              </button>
            </span>
          </Row>
          <div className="admin-danger-zone">
            <p className="admin-danger-title">{t('admin.db.dangerZone')}</p>
            <Row title={t('admin.db.content')} note={t('admin.db.contentHint')}>
              <button
                type="button"
                className="secondary-button danger"
                onClick={() =>
                  onDanger({
                    title: t('admin.db.content'),
                    label: t('admin.db.contentButton'),
                    word: data.name,
                    body: <p>{t('admin.db.contentHint')}</p>,
                    run: (withoutBackup) => apiSend('POST', adminApi.content(), { confirm: data.name, without_backup: withoutBackup }),
                  })
                }
              >
                {t('admin.db.contentButton')}
              </button>
            </Row>
            <Row title={t('admin.db.reset')} note={t('admin.db.resetHint')}>
              <button
                type="button"
                className="primary-button danger"
                onClick={() =>
                  onDanger({
                    title: t('admin.db.reset'),
                    label: t('admin.db.resetButton'),
                    word: data.name,
                    body: <p>{t('admin.db.resetHint')}</p>,
                    run: (withoutBackup) => apiSend('POST', adminApi.reset(), { confirm: data.name, without_backup: withoutBackup }),
                  })
                }
              >
                {t('admin.db.resetButton')}
              </button>
            </Row>
          </div>
        </>
      )}
    </section>
  )
}

// «Base de datos»: its tables, emptying them or the old content (always with a copy first,
// unless unticked), and the copies (made each day, by hand or before deleting anything).
export const DatabaseTab = () => {
  const first = useApi<AdminDatabase>(adminApi.database())
  const [fresh, setFresh] = useState<AdminDatabase | null>(null)
  const [danger, setDanger] = useState<Danger | null>(null)
  const reload = () => {
    invalidate(ADMIN_PATH)
    void apiGet<AdminDatabase>(adminApi.database())
      .then(setFresh)
      .catch(() => undefined)
  }
  return (
    <Async state={first} rows={3}>
      {(loaded) => {
        const data = fresh ?? loaded
        return (
          <div className="admin-database">
            <section className="admin-card admin-database-head">
              <dl className="admin-facts">
                <div className="admin-fact">
                  <dt>{t('admin.db.name')}</dt>
                  <dd>
                    <code>{data.name}</code>
                  </dd>
                </div>
                <div className="admin-fact">
                  <dt>{t('admin.size')}</dt>
                  <dd>{formatBytes(data.bytes)}</dd>
                </div>
                <div className="admin-fact">
                  <dt>{t('admin.tables')}</dt>
                  <dd>{formatFullCount(data.tables.length)}</dd>
                </div>
              </dl>
            </section>
            <Backups data={data} onChange={reload} />
            <MediaArchiveSection />
            <Maintenance data={data} onDanger={setDanger} onChange={reload} />
            <Tables data={data} onDanger={setDanger} />
            {danger && <DangerDialog danger={danger} backups={data.backups_available} onClose={() => setDanger(null)} onDone={reload} />}
          </div>
        )
      }}
    </Async>
  )
}
