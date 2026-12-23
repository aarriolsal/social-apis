import { Link, useParams } from 'react-router'
import type { XBroadcast, XSpace } from '@social-apis/x/api-types'
import { Avatar } from '../../components/Avatar'
import { Icon } from '../../components/Icons'
import { JsonLinks } from '../../components/JsonLinks'
import { VideoPlayer } from '../../components/VideoPlayer'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { xApi } from './api'
import { formatDate, formatFullCount } from '../../lib/format'

const BROADCAST_STATES: Record<string, string> = {
  RUNNING: 'En directo',
  ENDED: 'Terminado',
  NOT_STARTED: 'Programado',
  TIMED_OUT: 'Terminado',
}
const SPACE_STATES: Record<string, string> = { Running: 'En directo', Ended: 'Terminado', NotStarted: 'Programado', Canceled: 'Cancelado' }

const NotFound = ({ what, id }: { what: string; id: string }) => (
  <div className="error-state" role="status">
    <strong>No encontrado</strong>
    <span>
      X no tiene {what} con el ID {id}.
    </span>
  </div>
)

// Native HLS: Safari, Chrome 142+ and Edge. Elsewhere, the link to X.
const canPlayHls = () =>
  typeof document !== 'undefined' && document.createElement('video').canPlayType('application/vnd.apple.mpegurl') !== ''

const BroadcastView = ({ broadcast }: { broadcast: XBroadcast }) => {
  const playable = broadcast.stream_url && (broadcast.is_live || broadcast.has_replay) && canPlayHls()
  const state = broadcast.state ? (BROADCAST_STATES[broadcast.state] ?? broadcast.state) : null
  return (
    <article className="live-page">
      {playable ? (
        <div className="live-player">
          {/* Live: starts by itself, silent (browsers don't let it start with sound). */}
          <VideoPlayer
            src={broadcast.stream_url!}
            poster={broadcast.cover_url}
            autoPlay={broadcast.is_live}
            startMuted={broadcast.is_live}
            fit="contain"
            ratio={broadcast.width && broadcast.height ? `${broadcast.width} / ${broadcast.height}` : '16 / 9'}
          />
        </div>
      ) : (
        <div className="live-player live-player-off">
          {broadcast.cover_url && <img src={broadcast.cover_url} alt="" />}
          <p>
            {!broadcast.stream_url || (!broadcast.is_live && !broadcast.has_replay)
              ? 'Este directo no tiene grabación.'
              : 'Este navegador no reproduce directos de X (necesita HLS: Chrome, Edge o Safari).'}
          </p>
        </div>
      )}
      <header className="live-head">
        {state && (
          <span className={broadcast.is_live ? 'live-state on' : 'live-state'}>
            {broadcast.is_live ? '● ' : ''}
            {state}
          </span>
        )}
        <h1>{broadcast.title || 'Directo de X'}</h1>
        <p className="muted">
          {broadcast.host ? (
            <Link to={`/x/@${broadcast.host.username}`} className="live-host-link">
              <Avatar src={broadcast.host.avatar_url} name={broadcast.host.username} size={24} />
              {broadcast.host.name} <span className="muted">@{broadcast.host.username}</span>
            </Link>
          ) : null}
        </p>
        <p className="muted">
          {broadcast.is_live
            ? broadcast.watching != null && `${formatFullCount(broadcast.watching)} espectadores`
            : broadcast.watched != null && `${formatFullCount(broadcast.watched)} visualizaciones`}
          {broadcast.started_at && ` · ${broadcast.is_live ? 'Empezó' : 'Emitido'} el ${formatDate(broadcast.started_at)}`}
          {!broadcast.started_at && broadcast.scheduled_at && ` · Programado para el ${formatDate(broadcast.scheduled_at)}`}
        </p>
        <div className="profile-actions">
          {broadcast.post_id && (
            <Link to={`/x/status/${broadcast.post_id}`} className="text-button">
              <Icon name="reply" size={14} /> Ver el post y sus respuestas
            </Link>
          )}
          <a href={broadcast.url} target="_blank" rel="noreferrer noopener" className="text-button">
            <Icon name="external" size={14} /> Ver en X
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
      <Async state={broadcast} rows={2} notFound={<NotFound what="un directo" id={id} />}>
        {(data) => <BroadcastView broadcast={data} />}
      </Async>
      <JsonLinks paths={[xApi.broadcast(id)]} />
    </>
  )
}

const SpaceView = ({ space }: { space: XSpace }) => {
  const state = space.state ? (SPACE_STATES[space.state] ?? space.state) : null
  const live = space.state === 'Running'
  const people = [...space.admins, ...space.speakers.filter((speaker) => !space.admins.some((admin) => admin.id === speaker.id))]
  return (
    <article className="live-page space-page">
      <header className="live-head">
        {state && (
          <span className={live ? 'live-state on' : 'live-state'}>
            {live ? '● ' : ''}
            {state}
          </span>
        )}
        <p className="muted">Space · audio en directo</p>
        <h1>{space.title || 'Space de X'}</h1>
        {space.host && (
          <p>
            <Link to={`/x/@${space.host.username}`} className="live-host-link">
              <Avatar src={space.host.avatar_url} name={space.host.username} size={28} />
              {space.host.name} <span className="muted">@{space.host.username}</span>
            </Link>
          </p>
        )}
        <p className="muted">
          {live
            ? space.live_listeners != null && `${formatFullCount(space.live_listeners)} escuchando`
            : [
                space.live_listeners != null && `${formatFullCount(space.live_listeners)} oyentes en directo`,
                space.replay_listens != null &&
                  space.replay_listens > 0 &&
                  `${formatFullCount(space.replay_listens)} escuchas de la grabación`,
              ]
                .filter(Boolean)
                .join(' · ')}
        </p>
        <p className="muted">
          {space.started_at && `${live ? 'Empezó' : 'Fue'} el ${formatDate(space.started_at)}`}
          {!space.started_at && space.scheduled_at && `Programado para el ${formatDate(space.scheduled_at)}`}
          {space.ended_at && ` · terminó el ${formatDate(space.ended_at)}`}
        </p>
      </header>

      {people.length > 0 && (
        <section>
          <h2 className="section-title">Anfitriones y ponentes</h2>
          <ul className="space-people">
            {people.map((person, index) => (
              <li key={person.id ?? index} title={person.name ?? undefined}>
                <Avatar src={person.avatar_url?.replace('_normal', '_200x200') ?? null} name={person.name ?? '?'} size={56} />
              </li>
            ))}
          </ul>
          <p className="hint-inline muted">Sin sesión, X solo enseña la foto de quien participa, no su nombre.</p>
        </section>
      )}

      <div className="profile-actions">
        <a href={space.url} target="_blank" rel="noreferrer noopener" className="primary-button">
          <Icon name="external" size={14} /> {live ? 'Escuchar en X' : space.has_replay ? 'Escuchar la grabación en X' : 'Ver en X'}
        </a>
      </div>
      <p className="hint-inline muted">X no da el audio de los Spaces sin sesión: se escucha en X.</p>
    </article>
  )
}

// A Space (https://x.com/i/spaces/<id>): who is in it and how many listen.
export const XSpacePage = () => {
  const { id = '' } = useParams()
  const space = useApi<XSpace>(xApi.space(id))
  return (
    <>
      <Async state={space} rows={2} notFound={<NotFound what="un Space" id={id} />}>
        {(data) => <SpaceView space={data} />}
      </Async>
      <JsonLinks paths={[xApi.space(id)]} />
    </>
  )
}
