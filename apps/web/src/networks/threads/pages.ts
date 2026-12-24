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

const THREADS_URL = 'https://www.threads.com'

export const threadsProfile = defineProfile<ThreadsProfile>({
  path: threadsApi.user,
  view: (profile) => ({
    username: profile.username,
    name: profile.full_name || profile.username,
    avatar: profile.profile_pics.at(-1)?.url ?? profile.profile_pics[0]?.url ?? null,
    verified: profile.is_verified,
    bio: profile.biography,
    stats: [{ value: profile.follower_count, label: 'seguidores' }],
    url: `${THREADS_URL}/@${profile.username}`,
  }),
  useTabs: ({ username }) => [
    {
      id: 'threads',
      label: 'Hilos',
      path: threadsApi.userThreads(username),
      load: threadsPosts(threadsApi.userThreads(username), (data: ThreadsUserThreads) => data.threads.map(threadsEntry)),
      empty: 'Este perfil no tiene hilos públicos.',
      note: 'Sin sesión, Threads solo enseña los últimos hilos de cada perfil.',
      // Threads gives only the latest: what was kept while followed adds up under them.
      kept: true,
    },
    {
      id: 'replies',
      label: 'Respuestas',
      path: threadsApi.userReplies(username),
      load: threadsPosts(threadsApi.userReplies(username), (data: ThreadsUserReplies) => data.replies.map(threadsEntry)),
      empty: 'No hay respuestas.',
    },
    {
      id: 'media',
      label: 'Multimedia',
      path: threadsApi.userMedia(username),
      load: threadsPosts(threadsApi.userMedia(username), (data: ThreadsUserMedia) => data.threads.map(threadsEntry)),
      empty: 'No hay publicaciones con foto o vídeo.',
    },
    {
      id: 'reposts',
      label: 'Reposts',
      path: threadsApi.userReposts(username),
      load: threadsPosts(threadsApi.userReposts(username), (data: ThreadsUserReposts) =>
        data.reposts.map((repost) => ({ ...threadsEntry(repost.post), repostedBy: username })),
      ),
      empty: 'No hay reposts.',
    },
  ],
  notFound: (username) => `Threads no tiene un perfil público @${username}.`,
  Extra: ProfileExtra,
  paths: (username) => [threadsApi.userInterests(username), threadsApi.userLinks(username)],
})

export const threadsPost = definePost<ThreadsPost>({
  route: 'post/:code',
  path: ({ code }) => (code ? threadsApi.post(code) : null),
  view: (post) => ({ entry: threadsEntry(post), key: post.code, details: { url: post.url } }),
  notFound: 'Threads no tiene este post: puede que se haya borrado o sea de un perfil privado.',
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
    empty: 'Sin respuestas.',
  }),
  more: (post) => [
    {
      title: `Más de @${post.author.username}`,
      path: threadsApi.userThreads(post.author.username),
      load: threadsPosts(threadsApi.userThreads(post.author.username), (data: ThreadsUserThreads) => data.threads.map(threadsEntry)),
      empty: 'No tiene más hilos públicos.',
    },
    {
      title: 'Relacionados',
      path: threadsApi.postRelated(post.code),
      load: threadsPosts(threadsApi.postRelated(post.code), (data: ThreadsPostRelated) => data.related.map((item) => threadsEntry(item))),
      empty: 'Threads no sugiere hilos relacionados.',
    },
  ],
  paths: ({ code }) => (code ? [threadsApi.postParents(code), threadsApi.postReplies(code), threadsApi.postRelated(code)] : []),
})
