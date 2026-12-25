import { Link, useParams } from 'react-router'
import type { XCommunity, XCommunityMedia, XCommunityPosts } from '@social-apis/x/api-types'
import { Tabs } from '../../components/Tabs'
import { useTab, type Tab } from '../../lib/useTab'
import { Avatar } from '../../components/Avatar'
import { FollowButton } from '../../components/FollowButton'
import { Icon } from '../../components/Icons'
import { JsonLinks } from '../../components/JsonLinks'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { xApi } from './api'
import { formatCount, formatFullCount } from '../../lib/format'
import { useRecordVisit, type LibraryItem } from '../../lib/library'
import { EntryList } from '../../components/library/PagedEntries'
import { xEntry } from './feed'
import { formatJoined, NETWORK } from './shared'
import { t } from '../../lib/i18n'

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
    {community.banner_url && <img className="profile-banner" src={community.banner_url} alt="" referrerPolicy="no-referrer" />}
    <p className="muted">
      {t('x.community')}
      {community.topic && ` · ${community.topic}`}
    </p>
    <h1>{community.name}</h1>
    {community.description && <p className="pre-line">{community.description}</p>}
    <p className="profile-stats">
      {community.members != null && (
        <span>
          <strong title={formatFullCount(community.members)}>{formatCount(community.members)}</strong> {t('x.members')}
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
          {t('x.createdBy')} <Link to={`/x/@${community.creator.username}`}>@{community.creator.username}</Link>
          {community.created_at && t('x.createdIn', { date: formatJoined(community.created_at) })}
        </span>
      )}
      <span className="muted">{community.is_open ? t('x.open') : t('x.onRequest')}</span>
    </p>
    <div className="profile-actions">
      <FollowButton network={NETWORK} item={communityItem(community)} />
      <a href={community.url} target="_blank" rel="noreferrer noopener" className="text-button">
        <Icon name="external" size={14} /> {t('net.viewOnNetwork', { network: 'X' })}
      </a>
    </div>
    {community.rules.length > 0 && (
      <details className="community-rules">
        <summary>{t('x.rules', { count: community.rules.length })}</summary>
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
          <EntryList entries={data.posts.map((post) => xEntry(post))} empty={t('x.noVisible')} />
          <p className="hint-inline muted">{t('x.communityNote')}</p>
        </>
      )}
    </Async>
  )
}

const CommunityMedia = ({ id }: { id: string }) => {
  const media = useApi<XCommunityMedia>(xApi.communityMedia(id))
  return (
    <Async state={media} rows={3}>
      {(data) => (
        <>
          <EntryList entries={data.posts.map((post) => xEntry(post))} empty={t('x.noMediaVisible')} />
          <p className="hint-inline muted">{t('x.communityMediaNote')}</p>
        </>
      )}
    </Async>
  )
}

type CommunityTab = 'posts' | 'media'
const COMMUNITY_TABS: Tab<CommunityTab>[] = [
  { id: 'posts', label: t('x.highlights') },
  { id: 'media', label: t('net.media') },
]

const CommunityContent = ({ id }: { id: string }) => {
  const [tab, setTab] = useTab(COMMUNITY_TABS)
  return (
    <>
      <Tabs tabs={COMMUNITY_TABS} current={tab} onSelect={setTab} />
      {tab === 'posts' ? <CommunityPosts key={id} id={id} /> : <CommunityMedia key={id} id={id} />}
    </>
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
            <strong>{t('x.communityNotFoundTitle')}</strong>
            <span>{t('x.communityNotFound', { id })}</span>
          </div>
        }
      >
        {(data) => (
          <>
            <CommunityHeader community={data} />
            <CommunityContent id={data.id} />
          </>
        )}
      </Async>
      <JsonLinks paths={[xApi.community(id), xApi.communityPosts(id), xApi.communityMedia(id)]} />
    </>
  )
}
