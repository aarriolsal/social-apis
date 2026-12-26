import { Link, useParams } from 'react-router'
import type { XBroadcast, XSpace } from '@social-apis/x/apiTypes'
import { Avatar } from '../../components/Avatar'
import { Icon } from '../../components/Icons'
import { JsonLinks } from '../../components/JsonLinks'
import { VideoPlayer } from '../../components/VideoPlayer'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { xApi } from './api'
import { formatDate, formatFullCount } from '../../lib/format'
import { t } from '../../lib/i18n'

const BROADCAST_STATES: Record<string, string> = {
  RUNNING: t('x.state.live'),
  ENDED: t('x.state.ended'),
  NOT_STARTED: t('x.state.scheduled'),
  TIMED_OUT: t('x.state.ended'),
}
const SPACE_STATES: Record<string, string> = {
  Running: t('x.state.live'),
  Ended: t('x.state.ended'),
  NotStarted: t('x.state.scheduled'),
  Canceled: t('x.state.canceled'),
}

const NotFound = ({ text }: { text: string }) => (
  <div className="error-state" role="status">
    <strong>{t('net.notFound')}</strong>
    <span>{text}</span>
  </div>
)

// Native HLS: Safari, Chrome 142+ and Edge. Elsewhere, the link to X.
const canPlayHls = () =>
  typeof document !== 'undefined' && document.createElement('video').canPlayType('application/vnd.apple.mpegurl') !== ''

type Host = NonNullable<XBroadcast['host']>

const LiveState = ({ state, live }: { state: string | null; live: boolean }) =>
  state && (
    <span className={live ? 'live-state on' : 'live-state'}>
      {live ? '● ' : ''}
      {state}
    </span>
  )

const HostLink = ({ host, size }: { host: Host; size: number }) => (
  <Link to={`/x/@${host.username}`} className="live-host-link">
    <Avatar src={host.avatar_url} name={host.username} size={size} />
    {host.name} <span className="muted">@{host.username}</span>
  </Link>
)

// Playable here when it has a stream (live or recorded) and the browser plays HLS.
const BroadcastPlayer = ({ broadcast }: { broadcast: XBroadcast }) => {
  const recorded = broadcast.stream_url && (broadcast.is_live || broadcast.has_replay)
  if (!recorded || !canPlayHls())
    return (
      <div className="live-player live-player-off">
        {broadcast.cover_url && <img src={broadcast.cover_url} alt="" />}
        <p>{recorded ? t('x.noHls') : t('x.noRecording')}</p>
      </div>
    )
  return (
    <div className="live-player">
      {/* Live: starts by itself, silent (browsers don't let it start with sound). */}
      <VideoPlayer
        src={broadcast.stream_url}
        poster={broadcast.cover_url}
        autoPlay={broadcast.is_live}
        startMuted={broadcast.is_live}
        fit="contain"
        ratio={broadcast.width && broadcast.height ? `${broadcast.width} / ${broadcast.height}` : '16 / 9'}
      />
    </div>
  )
}

// How many watch (or watched) it, and when it started or is to start.
const BroadcastFacts = ({ broadcast }: { broadcast: XBroadcast }) => (
  <p className="muted">
    {broadcast.is_live
      ? broadcast.watching != null && t('x.watching', { count: formatFullCount(broadcast.watching) })
      : broadcast.watched != null && t('x.watched', { count: formatFullCount(broadcast.watched) })}
    {broadcast.started_at && t(broadcast.is_live ? 'x.startedOn' : 'x.airedOn', { date: formatDate(broadcast.started_at) })}
    {!broadcast.started_at && broadcast.scheduled_at && t('x.scheduledFor', { date: formatDate(broadcast.scheduled_at) })}
  </p>
)

const BroadcastView = ({ broadcast }: { broadcast: XBroadcast }) => {
  const state = broadcast.state ? (BROADCAST_STATES[broadcast.state] ?? broadcast.state) : null
  return (
    <article className="live-page">
      <BroadcastPlayer broadcast={broadcast} />
      <header className="live-head">
        <LiveState state={state} live={broadcast.is_live} />
        <h1>{broadcast.title || t('x.broadcastTitle')}</h1>
        <p className="muted">{broadcast.host && <HostLink host={broadcast.host} size={24} />}</p>
        <BroadcastFacts broadcast={broadcast} />
        <div className="profile-actions">
          {broadcast.post_id && (
            <Link to={`/x/status/${broadcast.post_id}`} className="text-button">
              <Icon name="reply" size={14} /> {t('x.seePost')}
            </Link>
          )}
          <a href={broadcast.url} target="_blank" rel="noreferrer noopener" className="text-button">
            <Icon name="external" size={14} /> {t('net.viewOnNetwork', { network: 'X' })}
          </a>
        </div>
      </header>
    </article>
  )
}

// A live video of X (https://x.com/i/broadcasts/<id>), playable here live or recorded.
export const XBroadcastPage = () => {
  const { id = '' } = useParams()
  const broadcast = useApi<XBroadcast>(xApi.broadcast(id))
  return (
    <>
      <Async state={broadcast} rows={2} notFound={<NotFound text={t('x.broadcastNotFound', { id })} />}>
        {(data) => <BroadcastView broadcast={data} />}
      </Async>
      <JsonLinks paths={[xApi.broadcast(id)]} />
    </>
  )
}

// How many listen now, or listened live and to the replay.
const listenersText = (space: XSpace, live: boolean) => {
  if (live) return space.live_listeners != null && t('x.listening', { count: formatFullCount(space.live_listeners) })
  return [
    space.live_listeners != null && t('x.liveListeners', { count: formatFullCount(space.live_listeners) }),
    space.replay_listens != null && space.replay_listens > 0 && t('x.replayListens', { count: formatFullCount(space.replay_listens) }),
  ]
    .filter(Boolean)
    .join(' · ')
}

const SpaceTimes = ({ space, live }: { space: XSpace; live: boolean }) => (
  <p className="muted">
    {space.started_at && t(live ? 'x.spaceStarted' : 'x.spaceWas', { date: formatDate(space.started_at) })}
    {!space.started_at && space.scheduled_at && t('x.spaceScheduled', { date: formatDate(space.scheduled_at) })}
    {space.ended_at && t('x.spaceEnded', { date: formatDate(space.ended_at) })}
  </p>
)

const SpacePeople = ({ people }: { people: XSpace['admins'] }) =>
  people.length > 0 && (
    <section>
      <h2 className="section-title">{t('x.hosts')}</h2>
      <ul className="space-people">
        {people.map((person, index) => (
          <li key={person.id ?? index} title={person.name ?? undefined}>
            <Avatar src={person.avatar_url?.replace('_normal', '_200x200') ?? null} name={person.name ?? '?'} size={56} />
          </li>
        ))}
      </ul>
      <p className="hint-inline muted">{t('x.hostsNote')}</p>
    </section>
  )

const listenLabel = (space: XSpace, live: boolean) => {
  if (live) return t('x.listen')
  return space.has_replay ? t('x.listenReplay') : t('net.viewOnNetwork', { network: 'X' })
}

const SpaceView = ({ space }: { space: XSpace }) => {
  const state = space.state ? (SPACE_STATES[space.state] ?? space.state) : null
  const live = space.state === 'Running'
  const people = [...space.admins, ...space.speakers.filter((speaker) => !space.admins.some((admin) => admin.id === speaker.id))]
  return (
    <article className="live-page space-page">
      <header className="live-head">
        <LiveState state={state} live={live} />
        <p className="muted">{t('x.spaceKind')}</p>
        <h1>{space.title || t('x.spaceTitle')}</h1>
        {space.host && (
          <p>
            <HostLink host={space.host} size={28} />
          </p>
        )}
        <p className="muted">{listenersText(space, live)}</p>
        <SpaceTimes space={space} live={live} />
      </header>

      <SpacePeople people={people} />

      <div className="profile-actions">
        <a href={space.url} target="_blank" rel="noreferrer noopener" className="primary-button">
          <Icon name="external" size={14} /> {listenLabel(space, live)}
        </a>
      </div>
      <p className="hint-inline muted">{t('x.noAudio')}</p>
    </article>
  )
}

// A Space (https://x.com/i/spaces/<id>): who is in it and how many listen.
export const XSpacePage = () => {
  const { id = '' } = useParams()
  const space = useApi<XSpace>(xApi.space(id))
  return (
    <>
      <Async state={space} rows={2} notFound={<NotFound text={t('x.spaceNotFound', { id })} />}>
        {(data) => <SpaceView space={data} />}
      </Async>
      <JsonLinks paths={[xApi.space(id)]} />
    </>
  )
}
