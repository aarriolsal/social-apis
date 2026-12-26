import { useState, type ReactNode } from 'react'
import { Async } from '../components/States'
import { ADMIN_PATH, adminApi, type AdminDatabase, type AdminTable } from '../lib/admin'
import { apiGet, apiSend, invalidate, useApi } from '../lib/api'
import { formatBytes, formatFullCount } from '../lib/format'
import { t } from '../lib/i18n'
import { may } from '../lib/access'
import { Backups } from './AdminBackups'
import { DangerDialog, type Danger } from './AdminDanger'
import { MediaArchiveSection } from './AdminMedia'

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

// Deleting all the content or the whole database: each asks to type the database's name.
const DangerZone = ({ data, onDanger }: { data: AdminDatabase; onDanger: (danger: Danger) => void }) => (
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
          <DangerZone data={data} onDanger={onDanger} />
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
