// Description of every endpoint in ./routes, served at GET /api/threads for the
// web's API explorer. endpoints.test.ts checks that both lists stay in sync.

import type { ApiCatalog, ApiEndpointParam } from '@social-apis/core'

export type { ApiCatalog, ApiEndpoint, ApiEndpointParam } from '@social-apis/core'

const userId: ApiEndpointParam = {
  name: 'userId',
  in: 'path',
  description: 'ID numérico del usuario (sale en el perfil)',
  example: '63055343223',
}

const postId: ApiEndpointParam = {
  name: 'postId',
  in: 'path',
  description: 'ID numérico del post o código de su URL (/@user/post/<código>)',
  example: 'DhJACmWiP3Y',
}

const q = (example: string): ApiEndpointParam => ({
  name: 'q',
  in: 'query',
  description: 'Texto a buscar',
  example,
})

const sort: ApiEndpointParam = {
  name: 'sort',
  in: 'query',
  description: 'all (Destacados + Recientes, sin duplicados), top o recent',
  example: 'all',
}

const tag: ApiEndpointParam = { name: 'tag', in: 'path', description: 'Nombre del tag, sin #', example: 'otan' }

export const threadsCatalog: ApiCatalog = {
  network: 'threads',
  basePath: '/api/threads',
  endpoints: [
    {
      method: 'GET',
      path: '/users',
      group: 'Usuarios',
      summary: 'Perfil por nombre de usuario',
      params: [{ name: 'userName', in: 'query', description: 'Nombre de usuario, sin @', example: 'zuck' }],
      raw: false,
    },
    { method: 'GET', path: '/users/:userId', group: 'Usuarios', summary: 'Perfil por ID', params: [userId], raw: false },
    { method: 'GET', path: '/users/:userId/threads', group: 'Usuarios', summary: 'Pestaña «Hilos»', params: [userId], raw: true },
    {
      method: 'GET',
      path: '/users/:userId/replies',
      group: 'Usuarios',
      summary: 'Pestaña «Respuestas»',
      params: [userId],
      raw: true,
    },
    {
      method: 'GET',
      path: '/users/:userId/media',
      group: 'Usuarios',
      summary: 'Pestaña «Multimedia»',
      params: [userId],
      raw: true,
    },
    { method: 'GET', path: '/users/:userId/reposts', group: 'Usuarios', summary: 'Pestaña «Reposts»', params: [userId], raw: true },
    {
      method: 'GET',
      path: '/users/:userId/interests',
      group: 'Usuarios',
      summary: 'Intereses del perfil',
      params: [userId],
      raw: true,
    },
    { method: 'GET', path: '/users/:userId/links', group: 'Usuarios', summary: 'Enlaces de la bio', params: [userId], raw: true },
    { method: 'GET', path: '/posts/:postId', group: 'Posts', summary: 'Un post', params: [postId], raw: true },
    { method: 'GET', path: '/posts/:postId/replies', group: 'Posts', summary: 'Respuestas a un post', params: [postId], raw: true },
    {
      method: 'GET',
      path: '/posts/:postId/parents',
      group: 'Posts',
      summary: 'Posts por encima de una respuesta',
      params: [{ ...postId, example: '4054932934126440993' }],
      raw: true,
    },
    { method: 'GET', path: '/posts/:postId/related', group: 'Posts', summary: 'Hilos relacionados', params: [postId], raw: true },
    { method: 'GET', path: '/search', group: 'Búsqueda', summary: 'Hilos por palabra clave', params: [q('inteligencia artificial'), sort], raw: true },
    { method: 'GET', path: '/search/users', group: 'Búsqueda', summary: 'Perfiles por palabra clave', params: [q('mosseri')], raw: true },
    { method: 'GET', path: '/search/tags', group: 'Búsqueda', summary: 'Sugerencias de tags', params: [q('españa')], raw: true },
    { method: 'GET', path: '/tags/:tag', group: 'Tags', summary: 'Contadores e hilos de un tag', params: [tag, sort], raw: true },
    { method: 'GET', path: '/tags/:tag/profiles', group: 'Tags', summary: 'Perfiles relacionados con un tag', params: [tag], raw: true },
  ],
}
