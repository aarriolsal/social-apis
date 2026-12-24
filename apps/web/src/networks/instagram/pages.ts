import type { InstagramPost, InstagramProfile } from '@social-apis/instagram/api-types'
import type { ProfileLinkItem } from '../../components/ProfileLinks'
import { linkLabel } from '../../lib/format'
import { definePost, defineProfile } from '../types'
import { instagramApi } from './api'
import { instagramPostEntry, profileGrid, reelPages, userGrid } from './feed'
import { resolveInstagramLink } from './links'
import { Highlights, SimilarAccounts } from './ProfileExtras'

// Its links (those to Instagram open here), then its Threads and Facebook.
const profileLinks = (profile: InstagramProfile): ProfileLinkItem[] => [
  ...profile.links.map((link): ProfileLinkItem => {
    const label = link.title || linkLabel(link.url)
    const internal = resolveInstagramLink(link.url)
    return internal ? { label, to: internal } : { label, href: link.url }
  }),
  ...(profile.threads_username ? [{ label: 'Threads', to: `/threads/@${profile.threads_username}` }] : []),
  ...(profile.facebook_page ? [{ label: profile.facebook_page.name, href: `https://www.facebook.com/${profile.facebook_page.id}` }] : []),
]

export const instagramProfile = defineProfile<InstagramProfile>({
  path: instagramApi.user,
  view: (profile) => ({
    username: profile.username,
    name: profile.full_name || profile.username,
    avatar: profile.profile_pic_url,
    verified: profile.is_verified,
    notes: profile.pronouns.length ? [profile.pronouns.join('/')] : [],
    bio: profile.biography,
    links: profileLinks(profile),
    stats: [
      { value: profile.followers, label: 'seguidores' },
      { value: profile.following, label: 'seguidos' },
    ],
    url: profile.url,
    closed: profile.is_private ? 'Esta cuenta es privada.' : null,
  }),
  useTabs: (profile) => [
    {
      id: 'posts',
      label: 'Publicaciones',
      path: instagramApi.user(profile.username),
      // Instagram's grid mixes in the reels: here they have their own tab.
      load: profileGrid(profile, (post) => !post.is_reel),
      empty: 'Este perfil no tiene publicaciones (aparte de los reels).',
    },
    {
      id: 'reels',
      label: 'Reels',
      path: instagramApi.userReels(profile.username),
      load: reelPages((cursor) => instagramApi.userReels(profile.username, cursor)),
      empty: 'Este perfil no tiene reels.',
    },
  ],
  notFound: (username) => `Instagram no tiene un perfil público con el nombre @${username}.`,
  Extra: Highlights,
  Below: SimilarAccounts,
  paths: (username) => [instagramApi.similar(username)],
})

const person = (user: InstagramPost['tagged'][number]) => ({
  name: user.full_name || user.username,
  handle: user.username,
  avatar: user.profile_pic_url,
  verified: user.is_verified,
})

export const instagramPost = definePost<InstagramPost>({
  route: 'p/:code',
  path: ({ code }) => (code ? instagramApi.post(code) : null),
  view: (post) => ({
    entry: instagramPostEntry(post),
    key: post.code,
    details: {
      place: post.location ? { label: post.location.name, to: `/instagram/locations/${post.location.id}` } : undefined,
      audio: post.audio ?? undefined,
      chips: post.topics.map((topic) => ({ label: topic.name, to: `/instagram/popular/${encodeURIComponent(topic.id)}` })),
      people: [
        { label: 'Con', people: post.coauthors.map(person) },
        { label: 'Etiquetados', people: post.tagged.map(person) },
      ],
      url: post.url,
    },
  }),
  notFound: 'Instagram no tiene este post: puede que se haya borrado o sea de una cuenta privada.',
  more: (post) => [
    ...(post.author
      ? [
          {
            title: `Más de @${post.author.username}`,
            load: userGrid(post.author.username),
            path: instagramApi.user(post.author.username),
            empty: `@${post.author.username} no tiene más publicaciones.`,
          },
        ]
      : []),
    // The reels Instagram's reel viewer plays after this one (same author first).
    ...(post.is_reel
      ? [
          {
            title: 'Más reels',
            load: reelPages((cursor) => instagramApi.related(post.code, cursor)),
            path: instagramApi.related(post.code),
            empty: 'Instagram no sugiere más reels.',
          },
        ]
      : []),
  ],
})
