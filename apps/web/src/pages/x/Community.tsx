import { Link, useParams } from 'react-router'
import type { XCommunity, XCommunityPosts } from '@social-apis/x/api-types'
import { Avatar } from '../../components/Avatar'
import { FavoriteButton } from '../../components/home/FavoriteButton'
import { Icon } from '../../components/Icons'
import { JsonLinks } from '../../components/JsonLinks'
import { Async } from '../../components/States'
import { useApi, xApi } from '../../lib/api'
import { formatCount, formatFullCount } from '../../lib/format'
import { useRecordVisit, type LibraryItem } from '../../lib/library'
import { PostList } from './PostCard'
import { formatJoined, NETWORK } from './shared'

const communityItem = (community: XCommunity): Omit<LibraryItem, 'at'> => ({
  kind: 'community',
  key: community.id,
  label: community.name,
  sublabel: community.topic ?? undefined,
  image: community.banner_url,
  path: `/x/communities/${community.id}`,
})

const CommunityHeader = ({ community }: { community: XCommunity }) => (
  <section className="profile-header">
    {community.banner_url && <img className="x-banner" src={community.banner_url} alt="" referrerPolicy="no-referrer" />}
    <p className="muted">Comunidad de X{community.topic && ` · ${community.topic}`}</p>
    <h1>{community.name}</h1>
    {community.description && <p className="pre-line">{community.description}</p>}
    <p className="profile-stats">
      {community.members != null && (
        <span>
          <strong title={formatFullCount(community.members)}>{formatCount(community.members)}</strong> miembros
        </span>
      )}
      {community.member_sample.length > 0 && (
        <span className="avatar-stack" aria-hidden>
          {community.member_sample.map((member) => (
            <Avatar key={member.id} src={member.avatar_url} name={member.username} size={24} />
          ))}
        </span>
      )}
      {community.creator && (
        <span>
          Creada por <Link to={`/x/@${community.creator.username}`}>@{community.creator.username}</Link>
          {community.created_at && ` en ${formatJoined(community.created_at)}`}
        </span>
      )}
      <span className="muted">{community.is_open ? 'Abierta' : 'Con solicitud'}</span>
    </p>
    <div className="profile-actions">
      <FavoriteButton network={NETWORK} item={communityItem(community)} />
      <a href={community.url} target="_blank" rel="noreferrer noopener" className="text-button">
        <Icon name="external" size={14} /> Ver en X
      </a>
    </div>
    {community.rules.length > 0 && (
      <details className="community-rules">
        <summary>{community.rules.length} normas</summary>
        <ol>
          {community.rules.map((rule) => (
            <li key={rule.name}>
              <strong>{rule.name}</strong>
              {rule.description && <span className="muted"> — {rule.description}</span>}
            </li>
          ))}
        </ol>
      </details>
    )}
  </section>
)

const CommunityPosts = ({ id }: { id: string }) => {
  const posts = useApi<XCommunityPosts>(xApi.communityPosts(id))
  return (
    <Async state={posts} rows={3}>
      {(data) => (
        <>
          <PostList posts={data.posts} empty="Sin publicaciones visibles." />
          <p className="hint-inline muted">Sin sesión, X solo enseña los 20 posts destacados de cada comunidad.</p>
        </>
      )}
    </Async>
  )
}

export const XCommunityPage = () => {
  const { id = '' } = useParams()
  const community = useApi<XCommunity>(xApi.community(id))
  useRecordVisit(NETWORK, community.status === 'success' ? communityItem(community.data) : null)

  return (
    <>
      <Async
        state={community}
        rows={2}
        notFound={
          <div className="error-state" role="status">
            <strong>No encontrada</strong>
            <span>X no tiene una comunidad con el ID {id}.</span>
          </div>
        }
      >
        {(data) => (
          <>
            <CommunityHeader community={data} />
            <h2 className="section-title">Destacados</h2>
            <CommunityPosts key={data.id} id={data.id} />
          </>
        )}
      </Async>
      <JsonLinks paths={[xApi.community(id), xApi.communityPosts(id)]} />
    </>
  )
}
