import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { NetworkMark } from '../components/NetworkMark'
import { Async } from '../components/States'
import { apiSend, useApi } from '../lib/api'
import { collectApi, formatInterval, INTERVALS, kindLabel, TOPIC_KIND, type Collector, type Target } from '../lib/collect'
import { formatCount, formatRelative } from '../lib/format'
import { NETWORKS } from '../networks'
import { StateTag, TargetActions, TargetName } from './CollectParts'
import { t } from '../lib/i18n'
import { serverText } from '../lib/serverText'
import { may } from '../lib/access'
import { errorMessage } from '../lib/errors'

const GROUP_LABEL = {
  trend: t('collectPage.group.trend'),
  search: t('collectPage.group.search'),
  item: t('collectPage.group.item'),
} as const
// Where the Archive shows what a collection brought.
const ORIGIN = { trend: 'trend', search: 'search' } as const

// A new collection: network, what, its values and how often.
const NewSchedule = ({
  open,
  onClose,
  collectors,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  collectors: Collector[]
  onCreated: () => void
}) => {
  const networks = NETWORKS.filter((network) => collectors.some((item) => item.network === network.id))
  const [network, setNetwork] = useState(networks[0]?.id ?? '')
  const offered = collectors.filter((item) => item.network === network)
  const [kind, setKind] = useState(offered[0]?.kind ?? '')
  const collector = offered.find((item) => item.kind === kind) ?? offered[0]
  const [values, setValues] = useState<Record<string, string>>({})
  const [interval, setInterval] = useState(180)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const valueOf = (name: string) => values[name] ?? collector?.params.find((param) => param.name === name)?.default ?? ''
  const pickNetwork = (id: string) => {
    setNetwork(id)
    setKind(collectors.find((item) => item.network === id)?.kind ?? '')
    setValues({})
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!collector) return
    setSaving(true)
    setError(null)
    try {
      await apiSend('POST', collectApi.schedules(), {
        network,
        kind: collector.kind,
        values: Object.fromEntries(collector.params.map((param) => [param.name, valueOf(param.name)])),
        interval,
      })
      setValues({})
      onCreated()
      onClose()
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('collectPage.newSchedule')}
      footer={
        <>
          <button type="button" className="secondary-button" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" form="new-schedule" className="primary-button" disabled={saving || !collector}>
            {t('collectPage.create')}
          </button>
        </>
      }
    >
      <form id="new-schedule" className="filter-dialog" onSubmit={(event) => void submit(event)}>
        <section className="filter-panel-section">
          <h3>{t('collectPage.network')}</h3>
          <div className="filter-options">
            {networks.map((item) => (
              <button
                key={item.id}
                type="button"
                className={item.id === network ? 'filter-option active' : 'filter-option'}
                onClick={() => pickNetwork(item.id)}
              >
                <NetworkMark network={item} size={16} /> {item.name}
              </button>
            ))}
          </div>
        </section>
        <section className="filter-panel-section">
          <h3>{t('collectPage.whatShort')}</h3>
          <div className="filter-options">
            {offered.map((item) => (
              <button
                key={item.kind}
                type="button"
                className={item.kind === collector?.kind ? 'filter-option active' : 'filter-option'}
                onClick={() => {
                  setKind(item.kind)
                  setValues({})
                }}
              >
                {serverText(item.label)}
              </button>
            ))}
          </div>
        </section>
        {collector && collector.params.length > 0 && (
          <section className="filter-panel-section collect-fields">
            {collector.params.map((param) => (
              <label key={param.name} className="collect-field">
                <span>{serverText(param.label)}</span>
                {param.options ? (
                  <select value={valueOf(param.name)} onChange={(event) => setValues({ ...values, [param.name]: event.target.value })}>
                    {param.options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {serverText(option.label)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={valueOf(param.name)}
                    placeholder={param.placeholder && serverText(param.placeholder)}
                    required
                    maxLength={100}
                    onChange={(event) => setValues({ ...values, [param.name]: event.target.value })}
                  />
                )}
              </label>
            ))}
          </section>
        )}
        <section className="filter-panel-section">
          <h3>{t('collectPage.every')}</h3>
          <div className="segmented" role="tablist" aria-label={t('collectPage.every')}>
            {INTERVALS.map((item) => (
              <button
                key={item.minutes}
                type="button"
                role="tab"
                aria-selected={interval === item.minutes}
                className={interval === item.minutes ? 'active' : undefined}
                onClick={() => setInterval(item.minutes)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </section>
        {error && <p className="error-text">{error}</p>}
      </form>
    </Dialog>
  )
}

const ScheduleCard = ({ target, collectors, onChange }: { target: Target; collectors: Collector[]; onChange: () => void }) => {
  const group = collectors.find((item) => item.network === target.network && item.kind === target.kind)?.group
  const origin = group === 'trend' || group === 'search' ? ORIGIN[group] : null
  return (
    <li className={target.state === 'paused' ? 'collect-card paused' : 'collect-card'}>
      <div className="collect-card-head">
        <TargetName target={target} sub={kindLabel(target.kind, collectors, target.network)} />
        <StateTag target={target} />
      </div>
      <dl className="collect-card-facts">
        <div>
          <dt>{t('collectPage.every')}</dt>
          <dd>{formatInterval(target.interval_minutes)}</dd>
        </div>
        <div>
          <dt>{t('collectPage.last')}</dt>
          <dd>{target.last_ok ? formatRelative(target.last_ok) : '—'}</dd>
        </div>
        <div>
          <dt>{t('collectPage.next')}</dt>
          <dd>{target.state === 'paused' ? '—' : formatRelative(target.next_run)}</dd>
        </div>
        <div>
          <dt>{t('collectPage.brought')}</dt>
          <dd>{target.last_posts != null ? formatCount(target.last_posts) : '—'}</dd>
        </div>
      </dl>
      {target.last_error && <p className="collect-card-error">{target.last_error}</p>}
      <div className="collect-card-foot">
        {origin ? (
          <Link to={`/archivo?origin=${origin}&network=${target.network}`} className="text-button">
            <Icon name="layers" size={14} /> {t('collectPage.inArchive')}
          </Link>
        ) : (
          <span />
        )}
        <TargetActions target={target} onChange={onChange} />
      </div>
    </li>
  )
}

// The collections set up by hand other than topics (trends, a profile or tag of one
// network…), by kind, and the button to add one.
export const SchedulesTab = ({ round, onChange }: { round: number; onChange: () => void }) => {
  const targets = useApi<{ targets: Target[] }>(collectApi.targets('schedule'), round)
  const collectors = useApi<{ collectors: Collector[] }>(collectApi.collectors())
  const [creating, setCreating] = useState(false)
  // A network's search is a topic's (TopicsTab).
  const known = collectors.status === 'success' ? collectors.data.collectors.filter((item) => item.kind !== TOPIC_KIND) : []

  return (
    <>
      <div className="collect-toolbar">
        <p className="muted">{t('collectPage.schedulesIntro')}</p>
        {may('collect.manage') && (
          <button type="button" className="secondary-button" onClick={() => setCreating(true)} disabled={!known.length}>
            <Icon name="plus" size={16} /> {t('collectPage.new')}
          </button>
        )}
      </div>
      <Async state={targets} rows={3}>
        {(answer) => {
          const data = { targets: answer.targets.filter((target) => target.kind !== TOPIC_KIND) }
          if (!data.targets.length) return null
          const groups = (['trend', 'search', 'item'] as const)
            .map((group) => ({
              group,
              targets: data.targets.filter(
                (target) => (known.find((item) => item.network === target.network && item.kind === target.kind)?.group ?? 'item') === group,
              ),
            }))
            .filter((item) => item.targets.length)
          return groups.map(({ group, targets: list }) => (
            <section key={group} className="archive-block">
              <h3 className="archive-block-title">
                {GROUP_LABEL[group]} <span className="archive-count">{list.length}</span>
              </h3>
              <ul className="collect-cards">
                {list.map((target) => (
                  <ScheduleCard key={target.id} target={target} collectors={known} onChange={onChange} />
                ))}
              </ul>
            </section>
          ))
        }}
      </Async>
      {creating && <NewSchedule open onClose={() => setCreating(false)} collectors={known} onCreated={onChange} />}
    </>
  )
}
