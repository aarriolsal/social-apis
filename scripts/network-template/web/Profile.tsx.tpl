import { useParams } from 'react-router'
import type { __PASCAL__User, __PASCAL__UserPosts } from '@social-apis/__ID__/api-types'
import { Avatar } from '../../components/Avatar'
import { FollowButton } from '../../components/FollowButton'
import { JsonLinks } from '../../components/JsonLinks'
import { FeedPost } from '../../components/library/FeedPost'
import { NotFound } from '../../components/NotFound'
import { RichText } from '../../components/RichText'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { formatCount } from '../../lib/format'
import { useRecordVisit, type LibraryItem } from '../../lib/library'
import { __CAMEL__Api } from './api'
import { __CAMEL__Entry } from './feed'
import { __UPPER___LINKS } from './links'

const libraryItem = (user: __PASCAL__User): Omit<LibraryItem, 'at'> => ({
  kind: 'profile',
  key: user.username,
  label: `@${user.username}`,
  sublabel: user.name ?? undefined,
  image: user.avatar_url,
  path: `/__ID__/@${user.username}`,
})

// A profile (/__ID__/@name): who it is and its latest posts.
export const __PASCAL__ProfilePage = () => {
  const { handle = '' } = useParams()
  const username = handle.replace(/^@/, '')
  const answer = useApi<__PASCAL__UserPosts>(handle.startsWith('@') ? __CAMEL__Api.posts(username) : null)
  useRecordVisit('__ID__', answer.status === 'success' ? libraryItem(answer.data.user) : null)
  if (!handle.startsWith('@')) return <NotFound />

  return (
    <div className="profile-page">
      <Async state={answer} notFound={<NotFound />}>
        {({ user, posts }) => (
          <>
            <section className="profile-header">
              <div className="profile-top">
                <div>
                  <h1>{user.name ?? user.username}</h1>
                  <p className="profile-handle">@{user.username}</p>
                </div>
                <Avatar src={user.avatar_url} name={user.username} size={84} />
              </div>
              {user.bio && <RichText text={user.bio} links={__UPPER___LINKS} />}
              {user.followers != null && (
                <p className="muted">
                  <strong>{formatCount(user.followers)}</strong> seguidores
                </p>
              )}
              <FollowButton network="__ID__" item={libraryItem(user)} />
            </section>
            <div className="post-list">
              {posts.map((post) => (
                <FeedPost key={post.id} entry={__CAMEL__Entry(post)} />
              ))}
            </div>
          </>
        )}
      </Async>
      <JsonLinks paths={[__CAMEL__Api.posts(username)]} />
    </div>
  )
}
