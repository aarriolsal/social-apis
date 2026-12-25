import { Link, useParams } from 'react-router'
import type { TikTokPlaylistPage as PlaylistData, TikTokUserPlaylists } from '@social-apis/tiktok/api-types'
import { JsonLinks } from '../../components/JsonLinks'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { tiktokApi } from './api'
import { PagedEntries } from '../../components/library/PagedEntries'
import { videoPages } from './feed'
import { t } from '../../lib/i18n'

const videoCount = (count: number | null) => (count == null ? null : t('tiktok.videoCount', { count }))

// A profile's playlists, as covers (like its videos); each one opens its page.
export const PlaylistGrid = ({ username }: { username: string }) => {
  const playlists = useApi<TikTokUserPlaylists>(tiktokApi.userPlaylists(username))
  return (
    <Async state={playlists} rows={2}>
      {(data) =>
        data.playlists.length ? (
          <ul className="entry-grid">
            {data.playlists.map((playlist) => (
              <li key={playlist.id}>
                <Link to={`/tiktok/playlist/${playlist.id}`} className="entry-grid-item" title={playlist.name}>
                  {playlist.cover_url ? (
                    <img src={playlist.cover_url} alt={playlist.name} loading="lazy" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="media-grid-placeholder">{playlist.name}</span>
                  )}
                  <span className="entry-grid-badge">{t('tiktok.list')}</span>
                  <span className="entry-grid-info">
                    <span className="entry-grid-author">{playlist.name}</span>
                    {playlist.video_count != null && <span>{videoCount(playlist.video_count)}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">{t('tiktok.noLists')}</p>
        )
      }
    </Async>
  )
}

// A playlist: its name, whose it is, and its videos.
export const TikTokPlaylistPage = () => {
  const { id = '' } = useParams()
  const playlist = useApi<PlaylistData>(tiktokApi.playlist(id))
  return (
    <>
      <Async state={playlist} rows={1} notFound={<p className="empty">{t('tiktok.listNotFound')}</p>}>
        {(data) => (
          <header className="page-header">
            <p className="muted">{t('tiktok.playlist')}</p>
            <h1>{data.name || t('tiktok.noName')}</h1>
            <p className="muted">
              {data.author && <Link to={`/tiktok/@${data.author.username}`}>@{data.author.username}</Link>}
              {data.author && data.video_count != null && ' · '}
              {videoCount(data.video_count)}
            </p>
          </header>
        )}
      </Async>
      <PagedEntries
        id={id}
        load={videoPages((cursor) => tiktokApi.playlist(id, cursor))}
        layout="grid"
        showAuthor
        paced
        empty={t('tiktok.emptyList')}
      />
      <JsonLinks paths={[tiktokApi.playlist(id)]} />
    </>
  )
}
