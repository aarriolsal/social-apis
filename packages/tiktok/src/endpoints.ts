// Description of every endpoint in ./routes, served at GET /api/tiktok for the web's API
// explorer. tiktok.test.ts checks that both lists stay in sync.

import type { ApiCatalog } from '@social-apis/core'

const user = { name: 'username', in: 'path' as const, description: 'Nombre de usuario, sin @', example: 'nasa' }
const video = { name: 'id', in: 'path' as const, description: 'ID de /video/<id>', example: '7716174815970856210' }
const pages = { name: 'pages', in: 'query' as const, description: 'Páginas a cargar (1-3, por defecto 1)', example: '1' }

export const tiktokCatalog: ApiCatalog = {
  network: 'tiktok',
  basePath: '/api/tiktok',
  endpoints: [
    {
      method: 'GET',
      path: '/users/:username',
      group: 'Perfiles',
      summary: 'Perfil: bio, enlace, seguidores, likes, nº de vídeos y si está en directo',
      params: [user],
      raw: true,
    },
    {
      method: 'GET',
      path: '/users/:username/videos',
      group: 'Perfiles',
      summary: 'Vídeos del perfil, unos 25 por página (la 1ª tarda unos segundos: se leen con un Chrome sin pantalla; las siguientes siguen bajando en la misma pestaña)',
      params: [user, { name: 'page', in: 'query', description: 'Página, de 1 a 20 (por defecto 1)', example: '1' }],
      raw: true,
    },
    {
      method: 'GET',
      path: '/videos/:id',
      group: 'Vídeos',
      summary: 'Un vídeo: descripción, autor, estadísticas, música, hashtags y subtítulos',
      params: [video],
      raw: true,
    },
    {
      method: 'GET',
      path: '/videos/:id/media',
      group: 'Vídeos',
      summary: 'El fichero MP4 del vídeo (admite Range). TikTok solo lo sirve con sus cookies: pasa por este servidor',
      params: [video],
      raw: false,
    },
    {
      method: 'GET',
      path: '/videos/:id/comments',
      group: 'Vídeos',
      summary: 'Primeros comentarios del vídeo (Chrome sin pantalla)',
      params: [video],
      raw: true,
    },
    {
      method: 'GET',
      path: '/videos/:id/related',
      group: 'Vídeos',
      summary: 'Vídeos relacionados (Chrome sin pantalla)',
      params: [video],
      raw: true,
    },
    {
      method: 'GET',
      path: '/explore/categories',
      group: 'Explorar',
      summary: 'Categorías de «Explorar»',
      params: [],
      raw: true,
    },
    {
      method: 'GET',
      path: '/explore',
      group: 'Explorar',
      summary: 'Vídeos populares de una categoría (cada llamada trae otros)',
      params: [{ name: 'category', in: 'query', description: 'ID de la categoría (120 = todas)', example: '104' }],
      raw: true,
    },
    {
      method: 'GET',
      path: '/live',
      group: 'Directos',
      summary: 'Directos en emisión ahora',
      params: [],
      raw: true,
    },
    {
      method: 'GET',
      path: '/search',
      group: 'Búsqueda (con cuenta)',
      summary: 'Buscar vídeos o personas. Necesita una cuenta de TikTok conectada en «Cuentas»',
      params: [
        { name: 'q', in: 'query', description: 'Texto o #hashtag', example: 'recetas' },
        { name: 'type', in: 'query', description: 'top, videos o users', example: 'top' },
        pages,
      ],
      raw: true,
    },
  ],
}
