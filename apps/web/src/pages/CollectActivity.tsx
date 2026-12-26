import { useState } from 'react'
import { Icon } from '../components/Icons'
import { LoadMore } from '../components/LoadMore'
import { Async } from '../components/States'
import { apiGet, useApi } from '../lib/api'
import { collectApi, formatDuration, kindLabel, SOURCE_LABEL, type Run, type Runs } from '../lib/collect'
import { formatCount, formatRelative } from '../lib/format'
import { NETWORKS } from '../networks'
import { NetworkChips, TargetName } from './CollectParts'
import { language, t } from '../lib/i18n'
import { errorMessage } from '../lib/errors'

const TIME = new Intl.DateTimeFormat(language(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const RunList = ({ filter, round }: { filter: { network: string | null; failed: boolean }; round: number }) => {
  const first = useApi<Runs>(collectApi.runs(filter), round)
  const [more, setMore] = useState<Run[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <Async state={first} rows={6}>
      {(data) => {
        const runs = [...data.runs, ...more]
        const loadMore = async () => {
          setLoading(true)
          setError(null)
          try {
            const page = await apiGet<Runs>(collectApi.runs(filter, runs.length))
            setMore((current) => [...current, ...page.runs])
          } catch (caught) {
            setError(errorMessage(caught))
          } finally {
            setLoading(false)
          }
        }
        if (!runs.length)
          return (
            <div className="archive-empty">
              <Icon name="clock" size={28} />
            </div>
          )
        return (
          <>
            <ul className="collect-runs">
              {runs.map((run) => (
                <li key={run.id} className={run.ok ? undefined : 'failed'}>
                  <span
                    className={run.ok ? 'collect-dot ok' : 'collect-dot'}
                    aria-label={run.ok ? t('collectPage.ok') : t('collectPage.error')}
                  />
                  <TargetName target={run} sub={`${kindLabel(run.kind)} · ${SOURCE_LABEL[run.source]}`} />
                  <span className="collect-run-error" title={run.error ?? undefined}>
                    {run.error}
                  </span>
                  <span className="collect-run-figure">{run.ok ? `${formatCount(run.posts)} posts` : ''}</span>
                  <span className="collect-run-figure muted">{formatDuration(run.duration_ms)}</span>
                  <time className="muted" dateTime={run.started_at} title={TIME.format(new Date(run.started_at))}>
                    {formatRelative(run.started_at)}
                  </time>
                </li>
              ))}
            </ul>
            <LoadMore hasMore={runs.length < data.total} loading={loading} error={error} onLoad={() => void loadMore()} />
          </>
        )
      }}
    </Async>
  )
}

// Each time a job ran (the last weeks): what, how long, what it brought or why it failed.
export const ActivityTab = ({ round }: { round: number }) => {
  const [network, setNetwork] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  return (
    <>
      <div className="collect-toolbar">
        <NetworkChips ids={NETWORKS.map((item) => item.id)} value={network} onChange={setNetwork} />
        <button
          type="button"
          className={failed ? 'filter-option active' : 'filter-option'}
          aria-pressed={failed}
          onClick={() => setFailed(!failed)}
        >
          {t('collectPage.onlyErrors')}
        </button>
      </div>
      <RunList key={`${network}:${failed}`} filter={{ network, failed }} round={round} />
    </>
  )
}
