import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from '../components/Icons'
import { JsonLinks } from '../components/JsonLinks'
import { NetworkMark } from '../components/NetworkMark'
import { Async } from '../components/States'
import { Tabs } from '../components/Tabs'
import { apiSend, invalidate, useApi } from '../lib/api'
import {
  collectApi,
  JOBS_PATH,
  topicChange,
  topicPath,
  type CollectIndex,
  type JobSettings,
  type Jobs,
  type TargetSource,
  type Topic,
  type Topics,
} from '../lib/collect'
import { formatCount, formatRelative } from '../lib/format'
import { useTab, type Tab } from '../lib/useTab'
import { networkById } from '../networks'
import { ActivityTab } from './CollectActivity'
import { SchedulesTab } from './CollectSchedules'
import { FollowedTab, IndexTab } from './CollectTargets'
import { TopicsTab } from './CollectTopics'
import { t } from '../lib/i18n'
import { serverText } from '../lib/serverText'
import { may } from '../lib/access'

type CollectTab = 'what' | 'activity'

const TABS: Tab<CollectTab>[] = [
  { id: 'what', label: t('collectPage.what') },
  { id: 'activity', label: t('collectPage.activity') },
]

// What today brought: new posts of the followed profiles and how each topic goes.
const Found = ({ jobs, topics }: { jobs: Jobs; topics: Topic[] }) => {
  const followed = jobs.followed_today.reduce((sum, item) => sum + item.posts, 0)
  const newToday = jobs.days.at(-1)?.posts ?? 0
  const hot = topics
    .filter((topic) => topic.found?.today)
    .sort((a, b) => (b.found?.today ?? 0) - (a.found?.today ?? 0))
    .slice(0, 3)
  return (
    <ul className="archive-figures collect-found">
      <li>
        <strong>{formatCount(newToday)}</strong> {t('collectPage.newToday')}
      </li>
      <li>
        <strong>{formatCount(followed)}</strong> {t('collectPage.ofFollowed')}
      </li>
      {hot.map((topic) => {
        const change = topicChange(topic.found)
        return (
          <li key={topic.query}>
            <Link to={topicPath(topic.query)}>
              <strong>{formatCount(topic.found?.today ?? 0)}</strong> {t('collectPage.ofTopic', { query: topic.query })}
            </Link>
            {change && <span className={change.startsWith('+') ? 'account-badge ok' : 'account-badge'}>{change}</span>}
          </li>
        )
      })}
      {jobs.deleted_today > 0 && (
        <li>
          <Link to="/archivo?deleted=1">
            <strong>{formatCount(jobs.deleted_today)}</strong> {t('collectPage.deleted')}
          </Link>
        </li>
      )}
      {jobs.today.failed > 0 && (
        <li>
          <span className="account-badge warn">{t('collectPage.failedToday', { count: jobs.today.failed })}</span>
        </li>
      )}
    </ul>
  )
}

// A part of «Qué se recoge»: its title, how many and how it goes.
const Part = ({ title, count, note, children }: { title: string; count?: number; note?: ReactNode; children: ReactNode }) => (
  <section className="archive-block collect-part">
    <h2 className="archive-block-title">
      {title} {count !== undefined && <span className="archive-count">{count}</span>}
      {note && <span className="muted collect-part-note">{note}</span>}
    </h2>
    {children}
  </section>
)

// Everything collected, with its state: topics, followed items, other collections and the
// networks' indexes (each only once it has items).
const WhatTab = ({ jobs, topics, round, onChange }: { jobs: Jobs; topics: Topic[]; round: number; onChange: () => void }) => {
  const live = jobs.groups.filter((group) => group.state !== 'rejected')
  const count = (sources: TargetSource[]) =>
    live.filter((group) => sources.includes(group.source)).reduce((sum, group) => sum + group.targets, 0)
  const lastOf = (sources: TargetSource[]) =>
    live
      .filter((group) => sources.includes(group.source))
      .map((group) => group.last_ok)
      .filter((at): at is string => Boolean(at))
      .sort()
      .at(-1)
  const note = (sources: TargetSource[]) => {
    const last = lastOf(sources)
    return last ? t('collectPage.upToDate', { when: formatRelative(last) }) : undefined
  }
  const indexes = useApi<{ indexes: CollectIndex[] }>(collectApi.indexes())
  const indexed = (network: string) =>
    live
      .filter((group) => group.network === network && (group.source === 'seed' || group.source === 'discovered'))
      .reduce((sum, group) => sum + group.targets, 0)
  return (
    <>
      <Part title={t('collectPage.topics')} count={topics.length}>
        <TopicsTab round={round} onChange={onChange} />
      </Part>
      <Part title={t('collectPage.followed')} count={count(['follow'])} note={note(['follow'])}>
        <FollowedTab round={round} onChange={onChange} />
      </Part>
      <Part title={t('collectPage.others')} count={count(['schedule']) - topics.reduce((sum, topic) => sum + topic.targets.length, 0)}>
        <SchedulesTab round={round} onChange={onChange} />
      </Part>
      {indexes.status === 'success' &&
        indexes.data.indexes
          .filter((index) => indexed(index.network) > 0)
          .map((index) => (
            <Part key={index.network} title={serverText(index.title)} count={indexed(index.network)}>
              <IndexTab index={index} round={round} onChange={onChange} settings={jobs.settings} />
            </Part>
          ))}
      {jobs.errors.length > 0 && <Errors errors={jobs.errors} />}
    </>
  )
}

const Errors = ({ errors }: { errors: Jobs['errors'] }) => {
  const [, setTab] = useTab(TABS)
  return (
    <>
      {errors.length > 0 && (
        <section className="archive-block">
          <h2 className="archive-block-title">
            {t('collectPage.errors')} <span className="archive-count">{errors.length}</span>
            <button type="button" className="text-button collect-more" onClick={() => setTab('activity')}>
              {t('collectPage.activity')}
            </button>
          </h2>
          <ul className="index-errors">
            {errors.map((error) => {
              const network = networkById(error.network)
              return (
                <li key={`${error.network}:${error.kind}:${error.key}`}>
                  {network && <NetworkMark network={network} size={16} />}
                  <strong>{error.key}</strong>
                  <span className="index-error-text">{error.last_error}</span>
                  <span className="account-badge warn">
                    {error.fails} {error.fails === 1 ? 'fallo' : 'fallos'}
                  </span>
                  <small className="muted">{formatRelative(error.last_run)}</small>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </>
  )
}

// Whether the collection runs: off (the server's choice), paused (an administrator's) or on.
const statusOf = (settings: JobSettings) => {
  if (!settings.enabled) return { label: t('collectPage.off'), tone: 'outline' }
  return settings.paused ? { label: t('collectPage.paused'), tone: 'warn' } : { label: t('collectPage.active'), tone: 'ok' }
}

// /recoleccion: what the server collects on its own (topics, followed items, other
// collections, the networks' indexes), what that found today, its activity and its settings.
export const CollectPage = () => {
  const [tab, setTab] = useTab(TABS)
  const [round, setRound] = useState(0)
  // Pausing it and its settings are the administration's.
  const admin = may('admin.collection')
  const jobs = useApi<Jobs>(collectApi.summary(), round)
  const topics = useApi<Topics>(collectApi.topics(), round)
  const topicList = topics.status === 'success' ? topics.data.topics : []
  // Answers are cached by path: drop them so everything is read again.
  const reload = () => {
    invalidate(JOBS_PATH)
    setRound((value) => value + 1)
  }
  const settings = jobs.status === 'success' ? jobs.data.settings : null
  const togglePause = async () => {
    if (!settings) return
    await apiSend('PUT', collectApi.settings(), { paused: !settings.paused })
    reload()
  }

  const status = settings && statusOf(settings)

  return (
    <div className="profile-page collect-page wide">
      <header className="archive-hero">
        <div className="archive-hero-top">
          <h1>
            {t('collectPage.title')} {status && <span className={`account-badge ${status.tone}`}>{status.label}</span>}
          </h1>
          <div className="collect-hero-actions">
            {admin && settings?.enabled && (
              <button type="button" className="secondary-button" onClick={() => void togglePause()}>
                <Icon name={settings.paused ? 'play' : 'pause'} size={16} />{' '}
                {settings.paused ? t('collectPage.resume') : t('collectPage.pause')}
              </button>
            )}
            {admin && (
              <Link to="/admin?tab=collection" className="secondary-button">
                <Icon name="sliders" size={16} /> {t('collectPage.settings')}
              </Link>
            )}
          </div>
        </div>
        {jobs.status === 'success' && <Found jobs={jobs.data} topics={topicList} />}
      </header>

      <Tabs tabs={TABS} current={tab} onSelect={setTab} />

      <div className="profile-tab">
        {tab === 'what' && (
          <Async state={jobs} rows={4}>
            {(data) => <WhatTab jobs={data} topics={topicList} round={round} onChange={reload} />}
          </Async>
        )}
        {tab === 'activity' && <ActivityTab round={round} />}
      </div>
      <JsonLinks paths={[collectApi.summary(), collectApi.topics(), collectApi.collectors(), collectApi.runs({})]} />
    </div>
  )
}
