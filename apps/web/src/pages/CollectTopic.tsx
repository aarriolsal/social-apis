import type { PostStats } from '@social-apis/db/apiTypes'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Avatar } from '../components/Avatar'
import { ConfirmDialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { JsonLinks } from '../components/JsonLinks'
import { PagedFeed } from '../components/library/PagedFeed'
import { NetworkMark } from '../components/NetworkMark'
import { Async } from '../components/States'
import { profilePath } from '../components/library/accounts'
import { apiSend, invalidate, useApi } from '../lib/api'
import { archiveApi, archiveSource } from '../networks/archive'
import { collectApi, formatInterval, JOBS_PATH, topicChange, topicTag, type Topic, type Topics } from '../lib/collect'
import { formatCount, formatRelative } from '../lib/format'
import { sourcePaths, usePagedSources } from '../lib/sources'
import { useTab, type Tab } from '../lib/useTab'
import { networkById } from '../networks'
import { TopicDialog } from './CollectTopics'
import { t } from '../lib/i18n'
import { may } from '../lib/access'

type TabId = 'recent' | 'popular'
const TABS: Tab<TabId>[] = [
  { id: 'recent', label: t('collectPage.recent') },
  { id: 'popular', label: t('collectPage.popular') },
]
const ARCHIVE = { id: 'archive', name: 'el archivo' }

// Today against the usual day of the week before.
const changeOf = (stats: PostStats) => {
  const before = stats.days.slice(-8, -1)
  const usual = Math.round(before.reduce((sum, day) => sum + day.posts, 0) / Math.max(1, before.length))
  const change = topicChange({ today: stats.today, week: stats.week, usual })
  return change && t('collectPage.overUsual', { change })
}

const Figures = ({ stats }: { stats: PostStats }) => {
  const change = changeOf(stats)
  return (
    <dl className="collect-figures">
      <div>
        <dt>{t('collectPage.today')}</dt>
        <dd>{formatCount(stats.today)}</dd>
        {change && <span className="muted">{change}</span>}
      </div>
      <div>
        <dt>{t('collectPage.week')}</dt>
        <dd>{formatCount(stats.week)}</dd>
      </div>
      <div>
        <dt>{t('collectPage.total')}</dt>
        <dd>{formatCount(stats.total)}</dd>
      </div>
      {stats.networks.map((item) => {
        const network = networkById(item.network)
        return (
          <div key={item.network}>
            <dt>
              {network && <NetworkMark network={network} size={14} />} {network?.name ?? item.network}
            </dt>
            <dd>{formatCount(item.posts)}</dd>
          </div>
        )
      })}
    </dl>
  )
}

// The accounts that publish most about it.
const Authors = ({ authors }: { authors: PostStats['authors'] }) =>
  authors.length ? (
    <section className="archive-block">
      <h2 className="archive-block-title">
        <Icon name="user" size={18} /> {t('collectPage.topAuthors')}
      </h2>
      <ol className="collect-authors">
        {authors.map((author) => {
          const network = networkById(author.network)
          const path = profilePath(author.network, author.username)
          const body = (
            <>
              <Avatar src={author.avatar_url} name={author.name ?? author.username} size={32} />
              <span className="collect-author-name">
                <strong>{author.name ?? author.username}</strong>
                <span className="muted">
                  {network && <NetworkMark network={network} size={12} />} @{author.username}
                </span>
              </span>
              <span className="archive-count">{formatCount(author.posts)}</span>
            </>
          )
          return <li key={`${author.network}:${author.username}`}>{path ? <Link to={path}>{body}</Link> : body}</li>
        })}
      </ol>
    </section>
  ) : null

// The posts the archive has of it: newest first, or the most viewed.
const Posts = ({ query, sort }: { query: string; sort: 'recent' | 'popular' }) => {
  const params = useMemo(() => new URLSearchParams({ q: query, sort: sort === 'popular' ? 'popular' : 'date' }), [query, sort])
  const sources = useMemo(() => [archiveSource(params)], [params])
  const paged = usePagedSources(sources)
  const state = paged.states[0]
  return (
    <PagedFeed
      entries={paged.lists[0] ?? []}
      more={paged.more}
      loading={state.status === 'loading' ? [ARCHIVE] : []}
      failed={state.status === 'error' ? [{ network: ARCHIVE, message: state.error.message }] : []}
      what={t('what.posts')}
      empty={t('collectPage.topicEmpty')}
      paths={sourcePaths(sources)}
    />
  )
}

// What it searches, how often and where; or that it isn't being collected.
const TopicSummary = ({ query, topic, known }: { query: string; topic: Topic | null | undefined; known: boolean }) => (
  <div>
    <h1>{query}</h1>
    {topic ? (
      <p className="muted">
        <span className={`account-badge ${topicTag(topic).tone}`}>{topicTag(topic).label}</span>{' '}
        {t('collectPage.searchedEvery', {
          interval: formatInterval(topic.interval_minutes),
          networks: topic.targets.map((target) => networkById(target.network)?.name ?? target.network).join(', '),
        })}
      </p>
    ) : (
      known && <p className="muted">{t('collectPage.notCollecting')}</p>
    )}
  </div>
)

const TopicActions = ({
  paused,
  onRun,
  onPause,
  onEdit,
  onRemove,
}: {
  paused: boolean
  onRun: () => void
  onPause: () => void
  onEdit: () => void
  onRemove: () => void
}) => (
  <div className="collect-topic-actions">
    <button type="button" className="secondary-button" onClick={onRun}>
      <Icon name="refresh" size={16} /> {t('collectPage.searchNow')}
    </button>
    <button type="button" className="secondary-button" onClick={onPause}>
      {paused ? t('collectPage.resume') : t('collectPage.pause')}
    </button>
    <button type="button" className="secondary-button" onClick={onEdit}>
      {t('collectPage.edit')}
    </button>
    <button type="button" className="text-button danger" onClick={onRemove}>
      {t('collectPage.remove')}
    </button>
  </div>
)

// What failed last time in each network, if anything.
const TopicErrors = ({ topic }: { topic: Topic }) =>
  topic.targets.some((target) => target.last_error) && (
    <ul className="collect-topic-errors">
      {topic.targets
        .filter((target) => target.last_error)
        .map((target) => (
          <li key={target.id} className="collect-card-error">
            {networkById(target.network)?.name ?? target.network}: {target.last_error}
            {target.last_run && <span className="muted"> ({formatRelative(target.last_run)})</span>}
          </li>
        ))}
    </ul>
  )

const SortTabs = ({ current, onSelect }: { current: TabId; onSelect: (id: TabId) => void }) => (
  <div className="segmented" role="tablist" aria-label={t('collectPage.sort')}>
    {TABS.map((item) => (
      <button
        key={item.id}
        type="button"
        role="tab"
        aria-selected={current === item.id}
        className={current === item.id ? 'active' : undefined}
        onClick={() => onSelect(item.id)}
      >
        {item.label}
      </button>
    ))}
  </div>
)

// A topic: what it found per day and in each network, who publishes most about it, and its
// posts; and editing, pausing or removing it.
export const CollectTopicPage = () => {
  const query = useParams().query ?? ''
  const navigate = useNavigate()
  const [round, setRound] = useState(0)
  const [tab, setTab] = useTab(TABS, 'orden')
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const topics = useApi<Topics>(collectApi.topics(), round)
  const statsPath = archiveApi.searchStats(new URLSearchParams({ q: query }))
  const stats = useApi<PostStats>(statsPath, round)
  const topic = topics.status === 'success' ? topics.data.topics.find((item) => item.query.toLowerCase() === query.toLowerCase()) : null
  const paused = topic ? topic.targets.every((target) => target.state === 'paused') : false
  // Answers are cached by path: drop them so everything is read again.
  const refresh = () => {
    invalidate(JOBS_PATH)
    invalidate(statsPath)
    invalidate('/api/content/search?')
    setRound((value) => value + 1)
  }
  const act = async (method: 'PATCH' | 'POST' | 'DELETE', path: string, body?: unknown) => {
    await apiSend(method, path, body)
    refresh()
  }

  return (
    <section className="profile-page collect-page wide collect-topic">
      <Link to="/recoleccion" className="text-button">
        <Icon name="back" size={14} /> {t('collectPage.title')}
      </Link>
      <header className="collect-topic-head">
        <TopicSummary query={query} topic={topic} known={topics.status === 'success'} />
        {topic && may('collect.manage') && (
          <TopicActions
            paused={paused}
            onRun={() => void act('POST', collectApi.runTopic(topic.query))}
            onPause={() => void act('PATCH', collectApi.topic(topic.query), { state: paused ? 'active' : 'paused' })}
            onEdit={() => setEditing(true)}
            onRemove={() => setRemoving(true)}
          />
        )}
      </header>
      {topic && <TopicErrors topic={topic} />}
      <Async state={stats} rows={2}>
        {(data) => (
          <>
            <Figures stats={data} />
            <Authors authors={data.authors} />
          </>
        )}
      </Async>
      <SortTabs current={tab} onSelect={setTab} />
      <Posts key={`${query}:${tab}:${round}`} query={query} sort={tab} />
      <JsonLinks paths={[collectApi.topics(), statsPath]} />
      {editing && topic && topics.status === 'success' && (
        <TopicDialog topic={topic} networks={topics.data.networks} onClose={() => setEditing(false)} onSaved={refresh} />
      )}
      <ConfirmDialog
        open={removing}
        title={t('collectPage.unfollowTopic', { query })}
        confirmLabel={t('collectPage.remove')}
        danger
        onConfirm={() => void act('DELETE', collectApi.topic(query)).then(() => navigate('/recoleccion'))}
        onCancel={() => setRemoving(false)}
      >
        {t('collectPage.keptInArchive')}
      </ConfirmDialog>
    </section>
  )
}
