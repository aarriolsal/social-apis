import type { InstagramPost, InstagramProfile } from '@social-apis/instagram/api-types'
import type { ProfileLinkItem } from '../../components/ProfileLinks'
import { linkLabel } from '../../lib/format'
import { definePost, defineProfile } from '../types'
import { instagramApi } from './api'
import { instagramPostEntry, profileGrid, reelPages, userGrid } from './feed'
import { resolveInstagramLink } from './links'
import { Highlights, SimilarAccounts } from './ProfileExtras'
import { t } from '../../lib/i18n'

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
      { value: profile.followers, label: t('counts.followers') },
      { value: profile.following, label: t('counts.following') },
    ],
    url: profile.url,
    closed: profile.is_private ? t('instagram.private') : null,
  }),
  useTabs: (profile) => [
    {
      id: 'posts',
      label: t('net.posts'),
      path: instagramApi.user(profile.username),
      // Instagram's grid mixes in the reels: here they have their own tab.
      load: profileGrid(profile, (post) => !post.is_reel),
      empty: t('instagram.noPosts'),
    },
    {
      id: 'reels',
      label: t('instagram.reels'),
      path: instagramApi.userReels(profile.username),
      load: reelPages((cursor) => instagramApi.userReels(profile.username, cursor)),
      empty: t('instagram.noProfileReels'),
    },
  ],
  notFound: (username) => t('instagram.profileNotFound', { username }),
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
        { label: t('instagram.with'), people: post.coauthors.map(person) },
        { label: t('instagram.tagged'), people: post.tagged.map(person) },
      ],
      url: post.url,
    },
  }),
  notFound: t('instagram.postNotFound'),
  more: (post) => [
    ...(post.author
      ? [
          {
            title: t('net.moreFrom', { username: post.author.username }),
            load: userGrid(post.author.username),
            path: instagramApi.user(post.author.username),
            empty: t('instagram.noMore', { username: post.author.username }),
          },
        ]
      : []),
    // The reels Instagram's reel viewer plays after this one (same author first).
    ...(post.is_reel
      ? [
          {
            title: t('instagram.moreReels'),
            load: reelPages((cursor) => instagramApi.related(post.code, cursor)),
            path: instagramApi.related(post.code),
            empty: t('instagram.noMoreReels'),
          },
        ]
      : []),
  ],
})
