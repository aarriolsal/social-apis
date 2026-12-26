// X's endpoints for profiles and search (part of xApi, api.ts).
import { endpoint, param } from '@social-apis/core/server'
import { searchSuggestionsWithAccount, searchWithAccount, SEARCH_TYPES } from './accountSearch'
import { fetchProfileTabWithAccount, PROFILE_TABS } from './accountProfile'
import { fetchHomeWithAccount, HOME_FEEDS } from './accountHome'
import { CURSOR_PATTERN, fetchUser, fetchUserHighlights, fetchUserPosts, POST_SORTS } from './fetch'
import { findTimeline, mapUser, mapUserHighlights, mapUserPosts, mapProfileTab, mapHome } from './map'
import { mapSearch, mapSearchSuggestions, mapSearchUsers } from './mapSearch'
import { searchUsers } from './search'
import { xPost, xProfile } from './store'
import { username, LONG_CURSOR_PATTERN } from './apiParams'
import type { Endpoint } from '@social-apis/core/server'

export const PROFILE_ENDPOINTS: Endpoint[] = [
  // ---------------------------------------------------------------- profiles
  endpoint({
    path: '/users/:username',
    group: 'Perfiles',
    summary: 'Perfil: bio, web, seguidores, nº de posts, fecha de alta',
    params: { username },
    load: fetchUser,
    map: mapUser,
    notFound: 'User not found',
    store: (profile) => ({ profiles: [xProfile(profile)] }),
  }),
  endpoint({
    path: '/users/:username/posts',
    group: 'Perfiles',
    summary: 'Los 5 últimos posts originales o los 5 con más likes, y el fijado',
    params: { username, sort: param.oneOf(POST_SORTS, 'recent', 'recent (últimos) o top (más likes)') },
    load: fetchUserPosts,
    map: (data, { username, sort }) => mapUserPosts({ username, sort, data }),
    notFound: 'User not found',
    store: (page) => ({ posts: [...(page.pinned ? [page.pinned] : []), ...page.posts].map(xPost) }),
  }),
  endpoint({
    path: '/users/:username/timeline',
    group: 'Perfiles',
    summary:
      'Con cuenta: una pestaña de su perfil (posts, respuestas, reposts o multimedia), de 20 en 20 (sin cuenta X da solo sus 5 últimos posts)',
    params: {
      username,
      tab: param.oneOf(PROFILE_TABS, 'posts', 'posts, replies (respuestas), reposts o media (multimedia)'),
      cursor: param.optional('next_cursor de la página anterior', '', { pattern: LONG_CURSOR_PATTERN, max: 8000 }),
    },
    load: ({ username, tab, cursor }) => fetchProfileTabWithAccount({ username, tab, cursor: cursor || undefined }),
    map: (data, { username, tab, cursor }) => mapProfileTab({ username, tab, cursor: cursor || null, data }),
    notFound: 'User not found',
    // A profile's reposts are by others: kept as that profile's (its source), so «Para ti»
    // shows them with whoever follows it.
    store: (found, { username, tab }) => ({
      posts: [...(found.pinned ? [found.pinned] : []), ...found.posts].map(xPost),
      ...(tab === 'reposts' ? { source: { kind: 'profile', key: username } } : {}),
    }),
  }),
  endpoint({
    path: '/home',
    group: 'Inicio',
    summary: 'Con cuenta: su inicio de x.com, «Para ti» (lo que X le recomienda) o «Siguiendo», de 20 en 20 y sin anuncios',
    params: {
      feed: param.oneOf(HOME_FEEDS, 'for-you', 'for-you (Para ti) o following (Siguiendo)'),
      cursor: param.optional('next_cursor de la página anterior', '', { pattern: LONG_CURSOR_PATTERN, max: 8000 }),
    },
    load: ({ feed, cursor }) => fetchHomeWithAccount({ feed, cursor: cursor || undefined }),
    map: (data, { feed }) => mapHome({ feed, data }),
    store: (page) => ({ posts: page.posts.map(xPost) }),
  }),
  endpoint({
    path: '/users/:username/highlights',
    group: 'Perfiles',
    summary: 'Posts destacados del perfil, de 20 en 20 (la web pide login para esta pestaña, la API no)',
    params: { username, cursor: param.optional('next_cursor de la página anterior', '', { pattern: CURSOR_PATTERN, max: 500 }) },
    // An unknown user (or a bad cursor) has no timeline.
    load: async ({ username, cursor }) => {
      const data = await fetchUserHighlights({ username, cursor: cursor ?? undefined })
      return data && findTimeline(data) ? data : null
    },
    map: (data, { username }) => mapUserHighlights({ username, data }),
    notFound: 'User not found',
    store: (page) => ({ posts: page.posts.map(xPost) }),
  }),
  endpoint({
    path: '/search/users',
    group: 'Perfiles',
    summary: 'Perfiles cuyo @nombre es lo escrito (sin sesión X no tiene buscador)',
    params: { q: param.query('@nombre o nombre', 'midudev') },
    load: ({ q }) => searchUsers({ query: q }),
    map: (users, { q }) => mapSearchUsers({ query: q, users }),
    store: (found) => ({ profiles: found.profiles.map(xProfile) }),
  }),

  // ---------------------------------------------------------------- search
  endpoint({
    path: '/search',
    group: 'Búsqueda (con cuenta)',
    summary: 'Buscar posts o personas en X. Necesita una cuenta de X conectada en «Cuentas»',
    params: {
      q: param.query('Texto, #hashtag, from:usuario… (la sintaxis de X)', 'inteligencia artificial'),
      type: param.oneOf(SEARCH_TYPES, 'top', 'Qué buscar'),
      cursor: param.optional('next_cursor de la página anterior', '', { pattern: LONG_CURSOR_PATTERN, max: 8000 }),
    },
    load: ({ q, type, cursor }) => searchWithAccount({ query: q, type, cursor: cursor ?? undefined }),
    map: (data, { q, type }) => mapSearch({ query: q, type, data }),
    store: (found) => ({ posts: found.posts.map(xPost), profiles: found.users.map(xProfile) }),
  }),
  endpoint({
    path: '/search/suggestions',
    group: 'Búsqueda (con cuenta)',
    summary: 'Lo que sugiere el buscador de x.com mientras escribes: búsquedas y perfiles. Necesita una cuenta de X',
    params: { q: param.query('Lo escrito hasta ahora', 'navid', { max: 100 }) },
    load: ({ q }) => searchSuggestionsWithAccount({ query: q }),
    map: (data, { q }) => mapSearchSuggestions({ query: q, data }),
  }),
]
