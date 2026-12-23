import { Link, useParams } from 'react-router'
import type { TelegramComments, TelegramPost } from '@social-apis/telegram/api-types'
import { Avatar } from '../../components/Avatar'
import { JsonLinks } from '../../components/JsonLinks'
import { MediaGallery } from '../../components/MediaGallery'
import { NotFound } from '../../components/NotFound'
import { RichText } from '../../components/RichText'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { formatCount, formatDate, formatRelative } from '../../lib/format'
import { telegramApi } from './api'
import { TELEGRAM_LINKS } from './links'
import { PostCard } from './PostCard'

const Comments = ({ username, id }: { username: string; id: string }) => {
  const comments = useApi<TelegramComments>(telegramApi.comments(username, id, 100))
  return (
    <Async state={comments} rows={2}>
      {(data) =>
        !data.available ? (
          <p className="hint-inline muted">Este canal no tiene comentarios (no tiene un grupo de discusión).</p>
        ) : (
          <section className="tg-comments">
            <h2 className="subsection-title">
              {data.total} {data.total === 1 ? 'comentario' : 'comentarios'}
              {data.total > data.comments.length && <span className="muted"> · los {data.comments.length} últimos</span>}
            </h2>
            {data.comments.length === 0 && <p className="empty">Nadie ha comentado todavía.</p>}
            {data.comments.map((comment) => (
              <article key={comment.id} className="tg-comment">
                {/* People's profiles are only on Telegram (the app opens channels). */}
                {comment.author.url ? (
                  <a href={comment.author.url} target="_blank" rel="noreferrer noopener" aria-label={comment.author.name}>
                    <Avatar src={comment.author.photo_url} name={comment.author.name} size={32} />
                  </a>
                ) : (
                  <Avatar src={comment.author.photo_url} name={comment.author.name} size={32} />
                )}
                <div>
                  <header className="post-header">
                    {comment.author.url ? (
                      <a href={comment.author.url} target="_blank" rel="noreferrer noopener">
                        <strong>{comment.author.name}</strong>
                      </a>
                    ) : (
                      <strong>{comment.author.name}</strong>
                    )}
                    {comment.reply_to_author && <span className="muted">→ {comment.reply_to_author}</span>}
                    {comment.created_at && (
                      <span className="post-time" title={formatDate(comment.created_at)}>
                        {formatRelative(comment.created_at)}
                      </span>
                    )}
                  </header>
                  {comment.text && <RichText text={comment.text} links={TELEGRAM_LINKS} />}
                  <MediaGallery media={comment.media.map((item) => ({ ...item, type: 'photo' }))} />
                  {comment.reactions.length > 0 && (
                    <span className="tg-reactions">
                      {comment.reactions.map((reaction, index) => (
                        <span key={index} className="tg-reaction">
                          {reaction.emoji ?? '✨'} {reaction.count != null ? formatCount(reaction.count) : ''}
                        </span>
                      ))}
                    </span>
                  )}
                </div>
              </article>
            ))}
          </section>
        )
      }
    </Async>
  )
}

// One post of a channel (/telegram/@<channel>/<id>) with its comments.
export const TelegramPostPage = () => {
  const { handle = '', id = '' } = useParams()
  const username = handle.startsWith('@') ? handle.slice(1) : null
  const post = useApi<TelegramPost>(username && /^\d+$/.test(id) ? telegramApi.post(username, id) : null)
  if (!username || !/^\d+$/.test(id)) return <NotFound />
  return (
    <>
      <p className="muted">
        <Link to={`/telegram/@${username}`}>← @{username}</Link>
      </p>
      <Async state={post} rows={2}>
        {(data) => <PostCard post={data} comments={false} />}
      </Async>
      <Comments username={username} id={id} />
      <JsonLinks paths={[telegramApi.post(username, id), telegramApi.comments(username, id, 100)]} />
    </>
  )
}
