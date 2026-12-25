# @social-apis/tiktok

Lectura de TikTok: perfiles, vídeos, comentarios, «Explorar» y directos **sin iniciar sesión**, y
búsqueda con una cuenta conectada.

| Archivo                             | Qué hace                                                                                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `src/client.ts`                     | Cookie anónima de visitante (`ttwid`), lectura de los datos que la web incrusta en sus páginas, llamadas JSON, caché breve y errores |
| `src/fetch.ts`                      | Perfil y vídeo (HTML), vídeos de un perfil, comentarios, categorías y vídeos de «Explorar», directos y búsqueda (con la cuenta)      |
| `src/map.ts`                        | Conversión al JSON limpio que devuelve la API                                                                                        |
| `src/api.ts`                        | Sus endpoints, declarados con `defineApi` (`@social-apis/core/server`): rutas, parámetros, catálogo de `GET /api/tiktok`             |
| `src/types.ts` / `src/api-types.ts` | Tipos de los datos de TikTok / del JSON de la API                                                                                    |

## Endpoints

Todos admiten `?raw=1` para la respuesta original de TikTok.

| Endpoint                                                       | Cómo            | Qué devuelve                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/tiktok/users/:username`                              | HTML            | Perfil: nombre, bio, enlace, avatar, verificación, seguidores, siguiendo, me gusta, nº de vídeos, si es privado y si está en directo                                                                                                                                                                                                           |
| `GET /api/tiktok/users/:username/videos?cursor=`               | JSON            | Vídeos del perfil, 15 por página y de los más nuevos a los más antiguos (`/api/creator/item_list/`). `next_cursor` (la fecha del último, en ms) da la página siguiente                                                                                                                                                                         |
| `GET /api/tiktok/users/:username/reposts?cursor=`              | JSON            | Vídeos que ha reposteado, 30 por página, con `next_cursor` (`/api/repost/item_list/`, sin firmas)                                                                                                                                                                                                                                              |
| `GET /api/tiktok/users/:username/stories?cursor=`              | JSON            | Historias de las últimas 24 horas, de la más antigua a la más nueva (`/api/story/item_list/?authorId=`, sin firmas; TikTok da 4 por página y se piden todas). El perfil dice si tiene (`has_stories`, de `UserStoryStatus`). Se guardan en el archivo con origen `story`, y al refrescar un perfil seguido también se piden, para no perderlas |
| `GET /api/tiktok/users/:username/playlists?cursor=`            | JSON            | Listas de reproducción: nombre, portada y nº de vídeos (`/api/user/playlist/`)                                                                                                                                                                                                                                                                 |
| `GET /api/tiktok/playlists/:id?cursor=`                        | JSON            | Una lista y sus vídeos, 30 por página (`/api/mix/detail/` y `/api/mix/item_list/`)                                                                                                                                                                                                                                                             |
| `GET /api/tiktok/videos/:id`                                   | HTML            | Vídeo: descripción, autor, estadísticas (reproducciones, me gusta, comentarios, compartidos, guardados), duración, portada, fotos (carruseles), música, hashtags, subtítulos, ubicación y si es anuncio o IA                                                                                                                                   |
| `GET /api/tiktok/videos/:id/media`                             | HTML + CDN      | El MP4 del vídeo, admite `Range`. El CDN de TikTok solo lo da con las cookies de la visita que dio su URL y su `referer`, así que pasa por el servidor                                                                                                                                                                                         |
| `GET /api/tiktok/videos/:id/subtitles/:language`               | WebVTT          | Subtítulos del vídeo en un idioma (los de `subtitles` en `/videos/:id`), servidos como `text/vtt` para un `<track>`: el CDN de TikTok no deja leerlos desde otra web                                                                                                                                                                           |
| `GET /api/tiktok/videos/:id/comments?cursor=`                  | JSON            | Comentarios, 20 por página, y el total (`/api/comment/list/`), con `next_cursor`                                                                                                                                                                                                                                                               |
| `GET /api/tiktok/videos/:id/comments/:comment/replies?cursor=` | JSON            | Respuestas a un comentario, 20 por página (`/api/comment/list/reply/`, sin sesión): cada una con `reply_to` (la respuesta a la que contesta y su autor, o `null` si contesta al comentario)                                                                                                                                                    |
| `GET /api/tiktok/explore/categories`                           | JSON            | Categorías de «Explorar»                                                                                                                                                                                                                                                                                                                       |
| `GET /api/tiktok/explore?category=120`                         | JSON            | Vídeos populares de una categoría; cada llamada trae otros (sin caché)                                                                                                                                                                                                                                                                         |
| `GET /api/tiktok/live`                                         | JSON            | Directos en emisión que TikTok sugiere a un visitante                                                                                                                                                                                                                                                                                          |
| `GET /api/tiktok/search?q=&type=top\|videos\|users&cursor=`    | JSON con cuenta | **Con cuenta.** Búsqueda de vídeos y usuarios (`/api/search/*/full/`), con `next_cursor`. Sin cuenta: 412 `account_required`. Sin probar todavía con una cuenta conectada                                                                                                                                                                      |

## Cómo funciona

- **HTML**: las páginas `tiktok.com/@usuario` y `tiktok.com/@/video/<id>` traen sus datos en
  `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">` (`webapp.user-detail`, `webapp.video-detail`).
  Cualquier autor vale en la URL del vídeo: TikTok lo busca por el id.
- **JSON**: TikTok firma las peticiones de su web (`X-Bogus`, `X-Gnarly`, `msToken`) con código
  ofuscado que no se reproduce, y la app no usa navegadores (ver `CLAUDE.md`). Se usan solo los
  endpoints que responden sin firmas, con la cookie de visitante `ttwid` (que TikTok da al abrir
  cualquier página y se renueva cada 6 h o cuando deja de aceptarla):
  - `/api/explore/*` y `webcast.tiktok.com/webcast/feed/`;
  - `/api/creator/item_list/` (vídeos de un perfil por su `secUid`, que sale de su página;
    `/api/post/item_list/`, el que usa la web, pide firmas);
  - `/api/comment/list/`, solo con `aid`, `aweme_id`, `count` y `cursor`: con el resto de
    parámetros de la web, TikTok pide las firmas y responde vacío.
- La búsqueda necesita sesión (sin ella la web de TikTok muestra «Hubo un problema»): se pide
  con las cookies de la cuenta (`@social-apis/accounts`) y los mismos parámetros mínimos. Si
  TikTok responde vacío (pide firmas), la API devuelve un error.
- Los vídeos se reproducen desde `/media`: el reproductor oficial (`/player/v1`, `/embed/v2`) solo
  muestra «Mira este vídeo en TikTok».

## Tendencias por periodo

TikTok no deja filtrar sus tendencias por fecha: «Explorar» da lo popular ahora, con vídeos de
días o semanas atrás. Las tendencias de hoy, de esta semana y de este mes de la web salen del
Archivo: los vídeos que la app vio en tendencias en ese periodo (los que recogen los trabajos de
«Explorar»), sean de cuando sean, los más vistos primero
(`/api/content/search?network=tiktok&origin=trend&seen_from=…&sort=popular`). Por fecha de
publicación salían muy pocos: casi ninguno es del mismo día.
Dependen, por tanto, de lo que se haya ido recogiendo.

## Sin hacer

- Vídeos relacionados (`/api/related/item_list/`) y el vídeo fijado de un perfil: solo responden
  con las firmas de la web.
- Probado con un HAR de la web (diciembre de 2026), sin firmas ni cuenta:
  - Responden vacíos o con error: los vídeos de un perfil por orden (`/api/post/item_list/`,
    `post_item_list_request_type` 0 recientes, 1 populares, 2 antiguos), seguidores y seguidos
    (`/api/user/list/`, `scene`), el perfil por API (`/api/user/detail/`; se lee de su HTML),
    usuarios sugeridos (`/api/discover/user/`), «Siguiendo» (`/api/recommend/item_list/`, sin
    vídeos) y `/api/preload/item_list/` (400).
  - Responden, pero no se usan todavía: colecciones públicas (`/api/user/collection_list/`; no se
    ha visto ninguna con contenido para saber su forma) y si unos vídeos siguen disponibles
    (`/api/item/availability/?itemIds=`).
  - El resto del HAR es de la propia web: telemetría, avisos, tiempo de pantalla, cartera, cookies.

- Páginas de música (`/music/…`) y hashtags (`/tag/…`): sin sesión llegan sin datos.
- `discover/<tema>` solo trae el título del tema; sus vídeos van firmados.
- Dramas (`/api/drama/*`): las categorías responden, la lista pide campos que no se han analizado.
