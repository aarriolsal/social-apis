import type { ReactNode } from 'react'
import { NetworkMark } from '../components/NetworkMark'
import { Async } from '../components/States'
import { adminApi, type AdminOverview } from '../lib/admin'
import { useApi } from '../lib/api'
import { formatBytes, formatDate, formatFullCount, formatRelative } from '../lib/format'
import { t } from '../lib/i18n'
import { networkById } from '../networks'
import type { AdminTab } from './Admin'

const Card = ({ title, children, onOpen }: { title: string; children: ReactNode; onOpen?: () => void }) => (
  <section className="admin-card">
    <header>
      <h2>{title}</h2>
      {onOpen && (
        <button type="button" className="link-button" onClick={onOpen}>
          {t('admin.open')}
        </button>
      )}
    </header>
    {children}
  </section>
)

const Fact = ({ label, value }: { label: string; value: ReactNode }) => (
  <div className="admin-fact">
    <dt>{label}</dt>
    <dd>{value}</dd>
  </div>
)

// The services: each network's, and whether it answers (or runs inside the gateway).
const Services = ({ overview }: { overview: AdminOverview }) => {
  const rows = [
    ...Object.entries(overview.services).map(([id, state]) => ({ id, state })),
    ...overview.in_process.map((id) => ({ id, state: 'in_process' as const })),
  ]
  return (
    <ul className="admin-services">
      {rows.map(({ id, state }) => {
        const network = networkById(id)
        return (
          <li key={id}>
            <span className="admin-service-name">
              {network && <NetworkMark network={network} size={18} />}
              {network?.name ?? id}
            </span>
            <span className={`account-badge ${state === 'down' ? 'danger' : 'ok'}`}>{t(`admin.service.${state}`)}</span>
          </li>
        )
      })}
    </ul>
  )
}

// «Resumen»: how the app is, at a glance; each card leads to its tab.
export const OverviewTab = ({ onOpen, available }: { onOpen: (tab: AdminTab) => void; available: AdminTab[] }) => {
  const opens = (tab: AdminTab) => (available.includes(tab) ? () => onOpen(tab) : undefined)
  const state = useApi<AdminOverview>(adminApi.overview())
  return (
    <Async state={state} rows={3}>
      {(overview) => (
        <div className="admin-grid">
          <Card title={t('admin.services')} onOpen={opens('networks')}>
            <Services overview={overview} />
          </Card>
          <Card title={t('admin.database')} onOpen={opens('database')}>
            <dl className="admin-facts">
              <Fact label={t('admin.size')} value={formatBytes(overview.database.bytes)} />
              <Fact label={t('admin.tables')} value={formatFullCount(overview.database.tables)} />
            </dl>
          </Card>
          <Card title={t('admin.users')} onOpen={opens('users')}>
            <dl className="admin-facts">
              <Fact label={t('admin.total')} value={formatFullCount(overview.users.total)} />
              <Fact label={t('admin.admins')} value={formatFullCount(overview.users.admins)} />
              <Fact label={t('admin.disabled')} value={formatFullCount(overview.users.disabled)} />
            </dl>
          </Card>
          <Card title={t('admin.collection')} onOpen={opens('collection')}>
            <dl className="admin-facts">
              <Fact
                label={t('admin.state')}
                value={
                  <span className={`account-badge ${!overview.jobs.enabled ? 'outline' : overview.jobs.paused ? 'warn' : 'ok'}`}>
                    {!overview.jobs.enabled
                      ? t('collectPage.off')
                      : overview.jobs.paused
                        ? t('collectPage.paused')
                        : t('collectPage.active')}
                  </span>
                }
              />
              <Fact label={t('admin.runsOk')} value={formatFullCount(overview.runs.ok)} />
              <Fact
                label={t('admin.runsFailed')}
                value={<span className={overview.runs.failed ? 'admin-bad' : undefined}>{formatFullCount(overview.runs.failed)}</span>}
              />
              <Fact label={t('admin.lastRun')} value={overview.runs.last ? formatRelative(overview.runs.last) : '–'} />
            </dl>
          </Card>
          <Card title={t('admin.server')}>
            <dl className="admin-facts">
              <Fact label={t('admin.startedAt')} value={<time dateTime={overview.started_at}>{formatDate(overview.started_at)}</time>} />
              <Fact label={t('admin.runtime')} value={overview.runtime} />
            </dl>
          </Card>
        </div>
      )}
    </Async>
  )
}
