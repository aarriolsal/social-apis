// X's endpoints for posts and communities (part of xApi, api.ts).
import { endpoint, param } from '@social-apis/core/server'
import { fetchRepliesWithAccount, REPLY_SORTS } from './accountReplies'
import { fetchArticle, fetchCommunity, fetchCommunityMedia, fetchCommunityPosts, fetchTweet } from './fetch'
import { mapSubtitleTracks, mapTweetPage, mapPostReplies } from './map'
import { mapArticle } from './mapArticle'
import { mapCommunity, mapCommunityMedia, mapCommunityPosts } from './mapCommunity'
import { fetchSubtitles, fetchSubtitleTracks } from './subtitles'
import { xPost } from './store'
import { mediaIndex, subtitleLanguage, postId, communityId, ifCommunity, LONG_CURSOR_PATTERN } from './apiParams'
import type { Endpoint } from '@social-apis/core/server'

export const POST_ENDPOINTS: Endpoint[] = [
  // ---------------------------------------------------------------- posts
  endpoint({
    path: '/posts/:id',
    group: 'Posts',
    summary: 'Un post con métricas, multimedia, cita, a qué responde y algunas respuestas',
    params: { id: postId('1585341984679469056') },
    load: fetchTweet,
    map: mapTweetPage,
    notFound: 'Post not found',
    store: (page) => ({ posts: [page, ...page.parents, ...page.reply_list].map(xPost) }),
  }),
  endpoint({
    path: '/posts/:id/subtitles',
    group: 'Posts',
    summary: 'Los idiomas de los subtítulos de un vídeo del post (muchos los genera X): de su lista HLS',
    params: { id: postId('2136315595142336512'), media: mediaIndex },
    load: fetchSubtitleTracks,
    map: (tracks, { id, media }) => mapSubtitleTracks({ id, media, tracks }),
    notFound: 'Video not found',
  }),
  endpoint({
    path: '/posts/:id/subtitles/:language',
    group: 'Posts',
    summary: 'Los subtítulos de un vídeo del post en un idioma, en un solo WebVTT para un <track> (X los da a trozos)',
    params: { id: postId('2136315595142336512'), language: subtitleLanguage, media: mediaIndex },
    handle: async ({ id, language, media }, context) => {
      const text = await fetchSubtitles({ id, language, media })
      if (text === null) return context.json({ error: 'Subtitles not found' }, 404)
      return new Response(text, { headers: { 'content-type': 'text/vtt; charset=utf-8', 'cache-control': 'private, max-age=3600' } })
    },
  }),
  endpoint({
    path: '/posts/:id/replies',
    group: 'Posts',
    summary: 'Con cuenta: todas sus respuestas, de página en página y en el orden elegido (sin cuenta X enseña solo unas pocas)',
    params: {
      id: postId('2135829560469991617'),
      sort: param.oneOf(REPLY_SORTS, 'relevance', 'relevance (relevantes), recent (recientes) o likes (más gustadas)'),
      cursor: param.optional('next_cursor de la página anterior', '', { pattern: LONG_CURSOR_PATTERN, max: 8000 }),
    },
    load: ({ id, sort, cursor }) => fetchRepliesWithAccount({ id, sort, cursor: cursor || undefined }),
    map: (data, { id, sort }) => mapPostReplies({ id, sort, data }),
    notFound: 'Post not found',
    store: (found) => ({ posts: found.posts.map(xPost) }),
  }),
  endpoint({
    path: '/posts/:id/article',
    group: 'Posts',
    summary: 'El artículo que publica un post: título, portada y texto por bloques',
    params: { id: postId('2133665154470683001', 'ID del post del artículo') },
    load: fetchArticle,
    map: mapArticle,
    notFound: 'This post has no article',
  }),

  // ---------------------------------------------------------------- communities
  endpoint({
    path: '/communities/:id',
    group: 'Comunidades',
    summary: 'Comunidad: descripción, tema, miembros, creador y reglas',
    params: { id: communityId },
    load: fetchCommunity,
    map: mapCommunity,
    notFound: 'Community not found',
  }),
  endpoint({
    path: '/communities/:id/posts',
    group: 'Comunidades',
    summary: 'Los 20 posts destacados (más gustados) de la comunidad',
    params: { id: communityId },
    load: ({ id }) => ifCommunity(id, () => fetchCommunityPosts({ id })),
    map: (data, { id }) => mapCommunityPosts({ id, data }),
    notFound: 'Community not found',
    store: (page, { id }) => ({ posts: page.posts.map(xPost), source: { kind: 'community', key: id } }),
  }),
  endpoint({
    path: '/communities/:id/media',
    group: 'Comunidades',
    summary: 'Los últimos posts con fotos o vídeos de la comunidad (hasta 30; sin sesión X no da más)',
    params: { id: communityId },
    load: ({ id }) => ifCommunity(id, () => fetchCommunityMedia({ id })),
    map: (data, { id }) => mapCommunityMedia({ id, data }),
    notFound: 'Community not found',
    store: (page, { id }) => ({ posts: page.posts.map(xPost), source: { kind: 'community', key: id } }),
  }),
]
