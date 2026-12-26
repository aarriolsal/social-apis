import type { XPostPage, XProfile } from '@social-apis/x/apiTypes'
import { useConnected } from '../../lib/accounts'
import { formatFullCount } from '../../lib/format'
import { useTab, type Tab } from '../../lib/useTab'
import { definePost, defineProfile, type ProfileTab } from '../types'
import { xApi } from './api'
import { PostArticle } from './Article'
import { authorPosts, xEntry, xPages } from './feed'
import { formatJoined } from './shared'
import { t } from '../../lib/i18n'

const VERIFIED_TYPE: Record<string, string> = {
  Business: t('x.verified.Business'),
  Government: t('x.verified.Government'),
}
const NEEDS_ACCOUNT = t('x.needsAccount')

export const xProfile = defineProfile<XProfile>({
  path: xApi.user,
  view: (profile) => ({
    username: profile.username,
    name: profile.name,
    avatar: profile.avatar_url,
    verified: profile.is_verified,
    notes: [
      ...(profile.verified_type ? [VERIFIED_TYPE[profile.verified_type] ?? profile.verified_type] : []),
      ...(profile.is_protected ? [t('x.protected')] : []),
    ],
    banner: profile.banner_url,
    bio: profile.bio,
    facts: [
      ...(profile.category ? [{ text: profile.category }] : []),
      ...(profile.location ? [{ text: `📍 ${profile.location}` }] : []),
      ...(profile.website ? [{ text: profile.website.label, href: profile.website.url, icon: 'link' as const }] : []),
      ...(profile.created_at ? [{ text: t('x.joined', { date: formatJoined(profile.created_at) }), muted: true }] : []),
    ],
    stats: [
      { value: profile.followers, label: t('counts.followers') },
      { value: profile.following, label: t('counts.followingVerb') },
      { value: profile.posts_count, label: t('counts.posts') },
    ],
    url: profile.url,
    closed: profile.is_protected ? t('x.protectedPosts') : null,
  }),
  // With the account, its tabs as x.com shows them logged in (all its posts, replies, reposts,
  // photos and videos, page after page); without, the 5 posts X shows (and what's kept of it).
  useTabs: ({ username }) => {
    const connected = useConnected('x')
    const accountTab = (id: 'replies' | 'reposts' | 'media', label: string, empty: string): ProfileTab => ({
      id,
      label,
      path: xApi.userTimeline(username, id),
      load: connected ? xPages((cursor) => xApi.userTimeline(username, id, cursor)) : null,
      empty,
      unavailable: connected === false ? NEEDS_ACCOUNT : undefined,
    })
    return [
      {
        id: 'recent',
        label: t('x.latest'),
        path: connected ? xApi.userTimeline(username, 'posts') : xApi.userPosts(username),
        load:
          connected === null
            ? null
            : connected
              ? xPages((cursor) => xApi.userTimeline(username, 'posts', cursor))
              : xPages(() => xApi.userPosts(username)),
        empty: t('x.noVisible'),
        note: connected ? undefined : t('x.fiveNote'),
        // Its posts are kept every time it's refreshed while followed: they add up over time.
        kept: connected === false,
      },
      accountTab('replies', t('net.replies'), t('x.noReplies')),
      accountTab('reposts', t('net.reposts'), t('x.noReposts')),
      accountTab('media', t('net.media'), t('x.noMedia')),
      {
        id: 'top',
        label: t('x.popular'),
        path: xApi.userPosts(username, 'top'),
        load: xPages(() => xApi.userPosts(username, 'top')),
        empty: t('x.noVisible'),
        note: t('x.popularNote'),
      },
      {
        id: 'highlights',
        label: t('x.highlights'),
        path: xApi.userHighlights(username),
        load: xPages((cursor) => xApi.userHighlights(username, cursor)),
        empty: t('x.noHighlights'),
      },
    ]
  },
  notFound: (username) => t('x.profileNotFound', { username }),
})

type ReplySort = 'relevance' | 'recent' | 'likes'
const REPLY_SORTS: Tab<ReplySort>[] = [
  { id: 'relevance', label: t('x.relevant') },
  { id: 'recent', label: t('x.recent') },
  { id: 'likes', label: t('x.mostLiked') },
]

export const xPost = definePost<XPostPage>({
  route: 'status/:id',
  path: ({ id }) => (id && /^\d{1,25}$/.test(id) ? xApi.post(id) : null),
  view: (post) => ({
    entry: xEntry(post),
    key: post.id,
    parents: post.parents.map((parent) => xEntry(parent)),
    details: { url: post.url },
  }),
  notFound: t('x.postNotFound'),
  // With the account, all of them page by page in the order chosen (as x.com's «Relevantes /
  // Recientes / Más gustados»); without, the few X shows.
  useReplies: (post) => {
    const connected = useConnected('x')
    const [sort, setSort] = useTab(REPLY_SORTS, 'orden')
    if (connected === null) return { key: 'waiting', load: null }
    if (connected)
      return {
        key: `${post.id}:${sort}`,
        load: { posts: xPages((cursor) => xApi.postReplies(post.id, sort, cursor), { hide: post.id }) },
        sorts: {
          tabs: REPLY_SORTS,
          current: sort,
          select: (id) => {
            const chosen = REPLY_SORTS.find((item) => item.id === id)
            if (chosen) setSort(chosen.id)
          },
        },
        empty: t('x.noVisibleReplies'),
      }
    return {
      key: `${post.id}:visible`,
      load: {
        posts: async () => ({
          entries: post.reply_list.map((reply) => ({
            ...xEntry(reply),
            replyTo: reply.reply_to?.id === post.id ? null : xEntry(reply).replyTo,
          })),
        }),
      },
      empty: t('x.noRepliesLoggedOut'),
      note:
        post.replies > post.reply_list.length
          ? t('x.someReplies', { shown: post.reply_list.length, total: formatFullCount(post.replies) })
          : undefined,
    }
  },
  more: (post) =>
    post.author
      ? [
          {
            title: t('net.moreFrom', { username: post.author.username }),
            load: authorPosts(post.author.username),
            path: xApi.userTimeline(post.author.username, 'posts'),
            empty: t('x.noMore'),
          },
        ]
      : [],
  Extra: PostArticle,
})
