// Description of every endpoint in ./routes, served at GET /api/instagram for
// the web's API explorer. endpoints.test.ts checks that both lists stay in sync.

import type { ApiCatalog } from '@social-apis/core'

export const instagramCatalog: ApiCatalog = {
  network: 'instagram',
  basePath: '/api/instagram',
  endpoints: [
    {
      method: 'GET',
      path: '/users/:username',
      group: 'Perfiles',
      summary: 'Perfil, destacadas y últimos 12 posts',
      params: [{ name: 'username', in: 'path', description: 'Nombre de usuario, sin @', example: 'midu.dev' }],
      raw: true,
    },
    {
      method: 'GET',
      path: '/users/:username/posts',
      group: 'Perfiles',
      summary: 'Posts del perfil de 12 en 12 (con el cursor de la tanda anterior)',
      params: [
        { name: 'username', in: 'path', description: 'Nombre de usuario, sin @', example: 'midu.dev' },
        {
          name: 'after',
          in: 'query',
          description: 'Cursor: posts_cursor del perfil o next_cursor de la tanda anterior (vacío: la primera)',
          example: '',
        },
      ],
      raw: true,
    },
    {
      method: 'GET',
      path: '/users/:username/similar',
      group: 'Perfiles',
      summary: 'Cuentas similares («Sugerencias para ti»)',
      params: [{ name: 'username', in: 'path', description: 'Nombre de usuario, sin @', example: 'midu.dev' }],
      raw: true,
    },
    {
      method: 'GET',
      path: '/search/users',
      group: 'Perfiles',
      summary: 'Buscar perfiles (vía Threads: solo cuentas con perfil en Threads)',
      params: [{ name: 'q', in: 'query', description: 'Nombre o palabra clave', example: 'midu' }],
      raw: true,
    },
    {
      method: 'GET',
      path: '/posts/:code',
      group: 'Posts',
      summary: 'Un post o reel, con comentarios y más posts del autor',
      params: [
        {
          name: 'code',
          in: 'path',
          description: 'Código de la URL (/p/<código>/ o /reel/<código>/) o ID numérico',
          example: 'DhGSoV5DadM',
        },
      ],
      raw: true,
    },
    {
      method: 'GET',
      path: '/posts/:code/related',
      group: 'Posts',
      summary: 'Reels que siguen a uno (primero del mismo autor), de 8 en 8',
      params: [
        { name: 'code', in: 'path', description: 'Código del reel o ID numérico', example: 'DhI7TXCtce2' },
        { name: 'after', in: 'query', description: 'Cursor: next_cursor de la tanda anterior (vacío: la primera)', example: '' },
      ],
      raw: true,
    },
    {
      method: 'GET',
      path: '/locations/:id',
      group: 'Ubicaciones',
      summary: 'Un lugar (categoría, coordenadas, dirección) y sus ~15 posts destacados',
      params: [{ name: 'id', in: 'path', description: 'ID de /explore/locations/<id>/', example: '212988663' }],
      raw: true,
    },
    {
      method: 'GET',
      path: '/popular/:keyword',
      group: 'Populares',
      summary: 'Reels populares de un tema (unos 25, con likes y fechas) y búsquedas relacionadas',
      params: [{ name: 'keyword', in: 'path', description: 'Tema, como en /popular/<tema>/', example: 'otan' }],
      raw: true,
    },
  ],
}
