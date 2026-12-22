import { useState } from 'react'
import { Link, useParams } from 'react-router'
import type { TikTokComments, TikTokRelated, TikTokVideo } from '@social-apis/tiktok/api-types'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { Icon } from '../../components/Icons'
import { JsonLinks } from '../../components/JsonLinks'
import { RichText } from '../../components/RichText'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { tiktokApi } from './api'
import { formatCount, formatDate, formatFullCount, formatRelative } from '../../lib/format'
import { useRecordVisit, type LibraryItem } from '../../lib/library'
import { NotFound } from '../../components/NotFound'
import { AccountGate } from './AccountNeeded'
import { formatDuration, NETWORK, needsAccount, TIKTOK_LINKS } from './shared'
import { VideoGrid } from './VideoGrid'

const libraryItem = (video: TikTokVideo): Omit<LibraryItem, 'at'> => ({
  kind: 'post',
  key: video.id,
  label: video.description.slice(0, 80) || 'Vídeo de TikTok',
  sublabel: video.author ? `@${video.author.username}` : undefined,
  image: video.cover_url,
  path: `/tiktok/video/${video.id}`,
})

const Stat = ({ value, label }: { value: number | null; label: string }) =>
  value == null ? null : (
    <span>
      <strong title={formatFullCount(value)}>{formatCount(value)}</strong> {label}
    </span>
  )

// The video file comes through the server (TikTok only serves it with its cookies);
// photo posts show their pictures.
const Player = ({ video }: { video: TikTokVideo }) => {
  const [failed, setFailed] = useState(false)

  if (video.kind === 'photos') {
    return (
      <div className="tiktok-photos">
        {video.images.map((url, index) => (
          <img key={url} src={url} alt={`Foto ${index + 1} de ${video.images.length}`} loading="lazy" referrerPolicy="no-referrer" />
        ))}
      </div>
    )
  }
  if (failed) {
    return (
      <div className="tiktok-player tiktok-player-failed">
        {video.cover_url && <img src={video.cover_url} alt="" referrerPolicy="no-referrer" />}
        <p>
          No se ha podido cargar el vídeo.{' '}
          <a href={video.url} target="_blank" rel="noreferrer noopener">
            Verlo en TikTok
          </a>
        </p>
      </div>
    )
  }
  return (
    <video
      className="tiktok-player"
      src={tiktokApi.media(video.id)}
      poster={video.cover_url ?? undefined}
      controls
      playsInline
      loop
      preload="metadata"
      onError={() => setFailed(true)}
    />
  )
}

const VideoDetails = ({ video }: { video: TikTokVideo }) => (
  <article className="tiktok-video">
    <Player video={video} />
    <div className="tiktok-video-info">
      {video.author && (
        <Link to={`/tiktok/@${video.author.username}`} className="profile-row">
          <Avatar src={video.author.avatar_url} name={video.author.username} size={44} />
          <span className="profile-row-text">
            <span className="profile-row-name">
              <strong>{video.author.name}</strong>
              {video.author.is_verified && <VerifiedBadge />}
            </span>
            <span className="muted">@{video.author.username}</span>
          </span>
        </Link>
      )}
      {video.description && <RichText text={video.description} links={TIKTOK_LINKS} />}
      <p className="profile-stats">
        <Stat value={video.stats.plays} label="reproducciones" />
        <Stat value={video.stats.likes} label="me gusta" />
        <Stat value={video.stats.comments} label="comentarios" />
        <Stat value={video.stats.shares} label="compartidos" />
        <Stat value={video.stats.saves} label="guardados" />
      </p>
      <p className="profile-stats muted">
        {video.created_at && <span title={formatDate(video.created_at)}>{formatRelative(video.created_at)}</span>}
        {video.duration != null && <span>⏱ {formatDuration(video.duration)}</span>}
        {video.kind === 'photos' && <span>🖼 {video.images.length} fotos</span>}
        {video.location && <span>📍 {video.location}</span>}
        {video.ai_generated && <span>Generado con IA</span>}
        {video.is_ad && <span>Anuncio</span>}
      </p>
      {video.music && (
        <p className="tiktok-music">
          ♫ {video.music.title}
          {video.music.author && <span className="muted"> · {video.music.author}</span>}
        </p>
      )}
      {video.hashtags.length > 0 && (
        <ul className="chips">
          {video.hashtags.map((tag) => (
            <li key={tag}>
              <Link to={`/tiktok/search?q=${encodeURIComponent(`#${tag}`)}`} className="chip">
                #{tag}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {video.subtitles.length > 0 && (
        <p className="profile-stats">
          <span className="muted">Subtítulos:</span>
          {video.subtitles.map((subtitle) => (
            <a key={subtitle.url} href={subtitle.url} target="_blank" rel="noreferrer noopener" className="profile-link">
              {subtitle.language}
            </a>
          ))}
        </p>
      )}
      <div className="profile-actions">
        <a href={video.url} target="_blank" rel="noreferrer noopener" className="text-button">
          <Icon name="external" size={14} /> Ver en TikTok
        </a>
      </div>
    </div>
  </article>
)

const Comments = ({ id }: { id: string }) => {
  const [attempt, setAttempt] = useState(0)
  const comments = useApi<TikTokComments>(tiktokApi.comments(id), attempt)
  if (needsAccount(comments)) return <AccountGate state={comments} what="ver los comentarios" onRetry={() => setAttempt(attempt + 1)} />
  return (
    <Async state={comments} rows={3}>
      {(data) =>
        data.comments.length ? (
          <ul className="comments">
            {data.comments.map((comment) => (
              <li key={comment.id} className="comment">
                <Avatar src={comment.author?.avatar_url} name={comment.author?.username ?? '?'} size={32} />
                <div>
                  <p className="comment-head">
                    {comment.author ? (
                      <Link to={`/tiktok/@${comment.author.username}`}>
                        <strong>{comment.author.name}</strong>
                      </Link>
                    ) : (
                      <strong>Anónimo</strong>
                    )}
                    {comment.created_at && <small className="muted"> · {formatRelative(comment.created_at)}</small>}
                  </p>
                  <RichText text={comment.text} links={TIKTOK_LINKS} />
                  <small className="muted">
                    ♥ {formatCount(comment.likes ?? 0)}
                    {comment.replies ? ` · ${comment.replies} respuestas` : ''}
                    {comment.liked_by_author ? ' · ❤ del autor' : ''}
                  </small>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Sin comentarios visibles.</p>
        )
      }
    </Async>
  )
}

const Related = ({ id }: { id: string }) => {
  const [attempt, setAttempt] = useState(0)
  const related = useApi<TikTokRelated>(tiktokApi.related(id), attempt)
  if (needsAccount(related))
    return <AccountGate state={related} what="ver los vídeos relacionados" onRetry={() => setAttempt(attempt + 1)} />
  return (
    <Async state={related} rows={2}>
      {(data) => <VideoGrid videos={data.videos} showAuthor empty="Sin vídeos relacionados." />}
    </Async>
  )
}

export const TikTokVideoPage = () => {
  const { id = '' } = useParams()
  const valid = /^\d{8,25}$/.test(id)
  const video = useApi<TikTokVideo>(valid ? tiktokApi.video(id) : null)
  useRecordVisit(NETWORK, video.status === 'success' ? libraryItem(video.data) : null)

  if (!valid) return <NotFound />

  return (
    <>
      <Async
        state={video}
        rows={3}
        notFound={
          <div className="error-state" role="status">
            <strong>No encontrado</strong>
            <span>Este vídeo no existe, es privado o lo han borrado.</span>
          </div>
        }
      >
        {(data) => (
          <>
            <VideoDetails video={data} />
            <h2 className="subsection-title">Comentarios</h2>
            <Comments id={data.id} />
            <h2 className="subsection-title">Relacionados</h2>
            <Related id={data.id} />
          </>
        )}
      </Async>
      <JsonLinks paths={[tiktokApi.video(id), tiktokApi.comments(id), tiktokApi.related(id)]} />
    </>
  )
}
