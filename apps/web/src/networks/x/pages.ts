import type { XPostPage, XProfile } from '@social-apis/x/api-types'
import { useConnected } from '../../lib/accounts'
import { formatFullCount } from '../../lib/format'
import { useTab, type Tab } from '../../lib/useTab'
import { definePost, defineProfile, type ProfileTab } from '../types'
import { xApi } from './api'
import { PostArticle } from './Article'
import { authorPosts, xEntry, xPages } from './feed'
import { formatJoined } from './shared'
import { t } from '../../lib/i18n'

const VERIFIED_TYPE: Record<string, string> = { Business: 'Organización verificada', Government: 'Cuenta gubernamental' }
const NEEDS_ACCOUNT = 'X solo enseña esta pestaña con sesión: conecta tu cuenta de X en «Cuentas».'

export const xProfile = defineProfile<XProfile>({
  path: xApi.user,
  view: (profile) => ({
    username: profile.username,
    name: profile.name,
    avatar: profile.avatar_url,
    verified: profile.is_verified,
    notes: [
      ...(profile.verified_type ? [VERIFIED_TYPE[profile.verified_type] ?? profile.verified_type] : []),
      ...(profile.is_protected ? ['🔒 Posts protegidos'] : []),
    ],
    banner: profile.banner_url,
    bio: profile.bio,
    facts: [
      ...(profile.category ? [{ text: profile.category }] : []),
      ...(profile.location ? [{ text: `📍 ${profile.location}` }] : []),
      ...(profile.website ? [{ text: profile.website.label, href: profile.website.url, icon: 'link' as const }] : []),
      ...(profile.created_at ? [{ text: `Se unió en ${formatJoined(profile.created_at)}`, muted: true }] : []),
    ],
    stats: [
      { value: profile.followers, label: t('counts.followers') },
      { value: profile.following, label: t('counts.followingVerb') },
      { value: profile.posts_count, label: t('counts.posts') },
    ],
    url: profile.url,
    closed: profile.is_protected ? 'Los posts de esta cuenta están protegidos.' : null,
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
        label: 'Últimos',
        path: connected ? xApi.userTimeline(username, 'posts') : xApi.userPosts(username),
        load:
          connected === null
            ? null
            : connected
              ? xPages((cursor) => xApi.userTimeline(username, 'posts', cursor))
              : xPages(() => xApi.userPosts(username)),
        empty: 'Sin publicaciones visibles.',
        note: connected
          ? undefined
          : 'Sin sesión, X solo enseña los 5 últimos posts originales de cada perfil (sin respuestas ni reposts).',
        // Its posts are kept every time it's refreshed while followed: they add up over time.
        kept: connected === false,
      },
      accountTab('replies', 'Respuestas', 'No ha respondido a nadie.'),
      accountTab('reposts', 'Reposts', 'No ha hecho reposts.'),
      accountTab('media', 'Multimedia', 'No ha publicado fotos ni vídeos.'),
      {
        id: 'top',
        label: 'Más populares',
        path: xApi.userPosts(username, 'top'),
        load: xPages(() => xApi.userPosts(username, 'top')),
        empty: 'Sin publicaciones visibles.',
        note: 'X solo enseña los 5 posts con más me gusta de cada perfil.',
      },
      {
        id: 'highlights',
        label: 'Destacados',
        path: xApi.userHighlights(username),
        load: xPages((cursor) => xApi.userHighlights(username, cursor)),
        empty: 'Este perfil no tiene posts destacados.',
      },
    ]
  },
  notFound: (username) => `X no tiene una cuenta pública @${username}: puede que no exista o esté suspendida.`,
})

type ReplySort = 'relevance' | 'recent' | 'likes'
const REPLY_SORTS: Tab<ReplySort>[] = [
  { id: 'relevance', label: 'Relevantes' },
  { id: 'recent', label: 'Recientes' },
  { id: 'likes', label: 'Más gustadas' },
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
  notFound: 'X no tiene este post: puede que se haya borrado o sea de una cuenta protegida.',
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
        sorts: { tabs: REPLY_SORTS, current: sort, select: (id) => setSort(id as ReplySort) },
        empty: 'No hay respuestas visibles.',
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
      empty: 'X no muestra respuestas sin sesión.',
      note:
        post.replies > post.reply_list.length
          ? `Sin sesión, X muestra ${post.reply_list.length} de ${formatFullCount(post.replies)} respuestas.`
          : undefined,
    }
  },
  more: (post) =>
    post.author
      ? [
          {
            title: `Más de @${post.author.username}`,
            load: authorPosts(post.author.username),
            path: xApi.userTimeline(post.author.username, 'posts'),
            empty: 'No tiene más posts.',
          },
        ]
      : [],
  Extra: PostArticle,
})
