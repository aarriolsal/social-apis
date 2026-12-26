import type { ReactNode } from 'react'
import { NetworkMark } from '../components/NetworkMark'
import { Async } from '../components/States'
import type { WatchdogEvent } from '@social-apis/contracts'
import { Icon } from '../components/Icons'
import type { IconName } from '../lib/icons'
import { adminApi, type AdminOverview, type ServiceRow, type ServicesStatus } from '../lib/admin'
import { useLiveApi } from '../lib/api'
import { formatBytes, formatDate, formatFullCount, formatRelative } from '../lib/format'
import { t } from '../lib/i18n'
import { networkById } from '../networks'
import type { AdminTab } from './Admin'

const Card = ({ title, children, onOpen, wide = false }: { title: string; children: ReactNode; onOpen?: () => void; wide?: boolean }) => (
  <section className={`admin-card${wide ? ' wide' : ''}`}>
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

// The services' names: a network's own, or the app's (gateway, watchdog).
const APP_SERVICES = ['gateway', 'watchdog', 'auth', 'users', 'backup']
const serviceName = (id: string) => networkById(id)?.name ?? (APP_SERVICES.includes(id) ? t(`servicesPanel.name.${id}` as never) : id)

const SERVICE_ICONS: Record<string, IconName> = {
  gateway: 'globe',
  watchdog: 'monitor',
  auth: 'shield',
  users: 'users',
  backup: 'database',
}

const ServiceMark = ({ id }: { id: string }) => {
  const network = networkById(id)
  if (network) return <NetworkMark network={network} size={18} />
  return <Icon name={SERVICE_ICONS[id] ?? 'layers'} size={18} />
}

const BADGE: Record<ServiceRow['state'], string> = {
  ok: 'ok',
  in_process: 'ok',
  degraded: 'warn',
  late: 'warn',
  down: 'danger',
  stopped: 'outline',
  unknown: 'outline',
}

const HINTED = ['degraded', 'late', 'down', 'stopped', 'unknown']

const checkName = (name: string) => t(`servicesPanel.check.${name}` as never, { defaultValue: name })

// One service: its state and, from its heartbeats, since when, how much memory and what fails.
const Service = ({ row }: { row: ServiceRow }) => {
  const facts = [
    // Only when it matters: a service working beats every 10 s anyway.
    row.last_seen && row.state !== 'ok' && t('servicesPanel.beat', { time: formatRelative(row.last_seen, { seconds: true }) }),
    row.started_at && row.state !== 'stopped' && t('servicesPanel.upSince', { time: formatRelative(row.started_at) }),
    row.memory !== null && t('servicesPanel.memory', { size: formatBytes(row.memory) }),
    row.instances > 1 && t('servicesPanel.copies', { count: row.instances }),
  ].filter(Boolean)
  return (
    <li className="admin-service">
      <span className="admin-service-name">
        <ServiceMark id={row.id} />
        {serviceName(row.id)}
      </span>
      <span className="admin-service-facts">
        {facts.length > 0 && <span>{facts.join(' · ')}</span>}
        {row.failing.length > 0 && (
          <span className="admin-bad">{t('servicesPanel.failing', { checks: row.failing.map(checkName).join(', ') })}</span>
        )}
        {HINTED.includes(row.state) && <span>{t(`servicesPanel.stateHint.${row.state}` as never)}</span>}
      </span>
      <span className={`account-badge ${BADGE[row.state]}`}>{t(`servicesPanel.state.${row.state}`)}</span>
    </li>
  )
}

const EVENT_ICON: Record<WatchdogEvent['kind'], IconName> = {
  up: 'play',
  restarted: 'refresh',
  degraded: 'close',
  late: 'clock',
  down: 'close',
  recovered: 'check',
  stopped: 'pause',
}
const BAD_EVENTS = ['degraded', 'late', 'down']

// What changed lately, as the watchdog saw it.
const Activity = ({ events }: { events: WatchdogEvent[] }) => (
  <section className="admin-activity">
    <h3>{t('servicesPanel.activity')}</h3>
    {events.length ? (
      <ol>
        {events.slice(0, 8).map((event) => (
          <li
            key={`${event.at} ${event.service} ${event.instance} ${event.kind}`}
            className={BAD_EVENTS.includes(event.kind) ? 'bad' : undefined}
          >
            <Icon name={EVENT_ICON[event.kind]} size={14} />
            <span>
              {t(`servicesPanel.event.${event.kind}`, { service: serviceName(event.service) })}
              {event.failing?.length ? ` (${event.failing.map(checkName).join(', ')})` : ''}
            </span>
            <time dateTime={event.at} title={formatDate(event.at)}>
              {formatRelative(event.at, { seconds: true })}
            </time>
          </li>
        ))}
      </ol>
    ) : (
      <p className="hint">{t('servicesPanel.noActivity')}</p>
    )}
  </section>
)

const Services = ({ status }: { status: ServicesStatus }) => (
  <>
    {status.watchdog !== 'ok' && (
      <p className={`admin-service-notice ${status.watchdog === 'down' ? 'warn' : ''}`}>
        {t(status.watchdog === 'down' ? 'servicesPanel.watchdogDown' : 'servicesPanel.watchdogOff')}
      </p>
    )}
    <ul className="admin-services">
      {status.services.map((row) => (
        <Service key={row.id} row={row} />
      ))}
    </ul>
    {status.watchdog === 'ok' && <Activity events={status.events} />}
  </>
)

// «Resumen»: how the app is, at a glance; each card leads to its tab.
export const OverviewTab = ({ onOpen, available }: { onOpen: (tab: AdminTab) => void; available: AdminTab[] }) => {
  const opens = (tab: AdminTab) => (available.includes(tab) ? () => onOpen(tab) : undefined)
  // Services change on their own: asked again every 10 s while it's open.
  const state = useLiveApi<AdminOverview>(adminApi.overview(), 10_000)
  return (
    <Async state={state} rows={3}>
      {(overview) => (
        <div className="admin-grid">
          <Card title={t('admin.services')} onOpen={opens('networks')} wide>
            <Services status={overview.services} />
          </Card>
          <Card title={t('admin.database')} onOpen={opens('database')}>
            <dl className="admin-facts">
              <Fact label={t('admin.size')} value={formatBytes(overview.database.bytes)} />
              <Fact label={t('admin.tables')} value={formatFullCount(overview.database.tables)} />
            </dl>
          </Card>
          <Card title={t('admin.users')} onOpen={opens('users')}>
            {overview.users ? (
              <dl className="admin-facts">
                <Fact label={t('admin.total')} value={formatFullCount(overview.users.total)} />
                <Fact label={t('admin.admins')} value={formatFullCount(overview.users.admins)} />
                <Fact label={t('admin.disabled')} value={formatFullCount(overview.users.disabled)} />
              </dl>
            ) : (
              <p className="muted">{t('admin.usersUnavailable')}</p>
            )}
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
