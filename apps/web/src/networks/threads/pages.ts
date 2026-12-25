import type {
  ThreadsPost,
  ThreadsPostParents,
  ThreadsPostRelated,
  ThreadsPostReplies,
  ThreadsProfile,
  ThreadsUserMedia,
  ThreadsUserReplies,
  ThreadsUserReposts,
  ThreadsUserThreads,
} from '@social-apis/threads/api-types'
import { apiGet } from '../../lib/api'
import { definePost, defineProfile } from '../types'
import { threadsApi } from './api'
import { threadsEntry, threadsPosts } from './feed'
import { ProfileExtra } from './ProfileExtra'
import { t } from '../../lib/i18n'

const THREADS_URL = 'https://www.threads.com'

export const threadsProfile = defineProfile<ThreadsProfile>({
  path: threadsApi.user,
  view: (profile) => ({
    username: profile.username,
    name: profile.full_name || profile.username,
    avatar: profile.profile_pics.at(-1)?.url ?? profile.profile_pics[0]?.url ?? null,
    verified: profile.is_verified,
    bio: profile.biography,
    stats: [{ value: profile.follower_count, label: t('counts.followers') }],
    url: `${THREADS_URL}/@${profile.username}`,
  }),
  useTabs: ({ username }) => [
    {
      id: 'threads',
      label: t('threads.threads'),
      path: threadsApi.userThreads(username),
      load: threadsPosts(threadsApi.userThreads(username), (data: ThreadsUserThreads) => data.threads.map(threadsEntry)),
      empty: t('threads.noThreads'),
      note: t('threads.threadsNote'),
      // Threads gives only the latest: what was kept while followed adds up under them.
      kept: true,
    },
    {
      id: 'replies',
      label: t('net.replies'),
      path: threadsApi.userReplies(username),
      load: threadsPosts(threadsApi.userReplies(username), (data: ThreadsUserReplies) => data.replies.map(threadsEntry)),
      empty: t('net.noRepliesYet'),
    },
    {
      id: 'media',
      label: t('net.media'),
      path: threadsApi.userMedia(username),
      load: threadsPosts(threadsApi.userMedia(username), (data: ThreadsUserMedia) => data.threads.map(threadsEntry)),
      empty: t('net.noMedia'),
    },
    {
      id: 'reposts',
      label: t('net.reposts'),
      path: threadsApi.userReposts(username),
      load: threadsPosts(threadsApi.userReposts(username), (data: ThreadsUserReposts) =>
        data.reposts.map((repost) => ({ ...threadsEntry(repost.post), repostedBy: username })),
      ),
      empty: t('net.noReposts'),
    },
  ],
  notFound: (username) => t('threads.profileNotFound', { username }),
  Extra: ProfileExtra,
  paths: (username) => [threadsApi.userInterests(username), threadsApi.userLinks(username)],
})

export const threadsPost = definePost<ThreadsPost>({
  route: 'post/:code',
  path: ({ code }) => (code ? threadsApi.post(code) : null),
  view: (post) => ({ entry: threadsEntry(post), key: post.code, details: { url: post.url } }),
  notFound: t('threads.postNotFound'),
  // The conversation above it comes apart: the post shows on its own until it arrives.
  loadParents: (post) => async (signal) =>
    (await apiGet<ThreadsPostParents>(threadsApi.postParents(post.code), signal)).parents.map((parent) => threadsEntry(parent)),
  // Its replies are posts too (each with its own replies).
  useReplies: (post) => ({
    key: post.code,
    load: {
      posts: threadsPosts(threadsApi.postReplies(post.code), (data: ThreadsPostReplies) =>
        data.replies.map((reply) => threadsEntry(reply)),
      ),
    },
    empty: t('net.noReplies'),
  }),
  more: (post) => [
    {
      title: t('net.moreFrom', { username: post.author.username }),
      path: threadsApi.userThreads(post.author.username),
      load: threadsPosts(threadsApi.userThreads(post.author.username), (data: ThreadsUserThreads) => data.threads.map(threadsEntry)),
      empty: t('threads.noMore'),
    },
    {
      title: t('net.related'),
      path: threadsApi.postRelated(post.code),
      load: threadsPosts(threadsApi.postRelated(post.code), (data: ThreadsPostRelated) => data.related.map((item) => threadsEntry(item))),
      empty: t('threads.noRelated'),
    },
  ],
  paths: ({ code }) => (code ? [threadsApi.postParents(code), threadsApi.postReplies(code), threadsApi.postRelated(code)] : []),
})
