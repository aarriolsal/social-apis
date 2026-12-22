// Description of every endpoint in ./routes, served at GET /api/x for the web's API
// explorer. x.test.ts checks that both lists stay in sync.

import type { ApiCatalog } from '@social-apis/core'

const sortParam = (fallback: string) => ({
  name: 'sort',
  in: 'query' as const,
  description: `recent (últimos) o top (más likes); por defecto ${fallback}`,
  example: fallback,
})

export const xCatalog: ApiCatalog = {
  network: 'x',
  basePath: '/api/x',
  endpoints: [
    {
      method: 'GET',
      path: '/users/:username',
      group: 'Perfiles',
      summary: 'Perfil: bio, web, seguidores, nº de posts, fecha de alta',
      params: [{ name: 'username', in: 'path', description: 'Nombre de usuario, sin @', example: 'NASA' }],
      raw: true,
    },
    {
      method: 'GET',
      path: '/users/:username/posts',
      group: 'Perfiles',
      summary: 'Los 5 últimos posts originales o los 5 con más likes, y el fijado',
      params: [{ name: 'username', in: 'path', description: 'Nombre de usuario, sin @', example: 'NASA' }, sortParam('recent')],
      raw: true,
    },
    {
      method: 'GET',
      path: '/search/users',
      group: 'Perfiles',
      summary: 'Perfiles cuyo @nombre es lo escrito (sin sesión X no tiene buscador)',
      params: [{ name: 'q', in: 'query', description: '@nombre o nombre', example: 'midudev' }],
      raw: true,
    },
    {
      method: 'GET',
      path: '/search',
      group: 'Búsqueda (con cuenta)',
      summary: 'Buscar posts o personas en X. Necesita una cuenta de X conectada en «Cuentas»',
      params: [
        { name: 'q', in: 'query', description: 'Texto, #hashtag, from:usuario… (la sintaxis de X)', example: 'inteligencia artificial' },
        { name: 'type', in: 'query', description: 'top, latest, people o media', example: 'latest' },
        { name: 'pages', in: 'query', description: 'Páginas de resultados (1-4, por defecto 2)', example: '2' },
      ],
      raw: true,
    },
    {
      method: 'GET',
      path: '/posts/:id',
      group: 'Posts',
      summary: 'Un post con métricas, multimedia, cita, a qué responde y algunas respuestas',
      params: [{ name: 'id', in: 'path', description: 'ID de /status/<id>', example: '1585341984679469056' }],
      raw: true,
    },
    {
      method: 'GET',
      path: '/communities/:id',
      group: 'Comunidades',
      summary: 'Comunidad: descripción, tema, miembros, creador y reglas',
      params: [{ name: 'id', in: 'path', description: 'ID de /i/communities/<id>', example: '1493446837214187523' }],
      raw: true,
    },
    {
      method: 'GET',
      path: '/communities/:id/posts',
      group: 'Comunidades',
      summary: 'Los 20 posts destacados (más gustados) de la comunidad',
      params: [{ name: 'id', in: 'path', description: 'ID de /i/communities/<id>', example: '1493446837214187523' }],
      raw: true,
    },
    {
      method: 'GET',
      path: '/users/:username/highlights',
      group: 'Perfiles',
      summary: 'Posts destacados del perfil, de 20 en 20 (la web pide login para esta pestaña, la API no)',
      params: [
        { name: 'username', in: 'path', description: '@usuario', example: 'NASA' },
        { name: 'cursor', in: 'query', description: 'next_cursor de la página anterior', example: '' },
      ],
      raw: true,
    },
    {
      method: 'GET',
      path: '/trending',
      group: 'Tendencias',
      summary: 'Unos 25 posts en tendencia del último día, semana o mes, para un idioma (y su región)',
      params: [
        { name: 'period', in: 'query', description: 'day, week o month', example: 'day' },
        { name: 'lang', in: 'query', description: 'es, en, pt, fr, de, it o ja', example: 'es' },
      ],
      raw: true,
    },
  ],
}
