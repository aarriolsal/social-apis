# @social-apis/tiktok

Lectura de TikTok: perfiles, vídeos, comentarios, «Explorar» y directos **sin iniciar sesión**, y
búsqueda con una cuenta conectada.

| Archivo                             | Qué hace                                                                                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `src/client.ts`                     | Cookie anónima de visitante (`ttwid`), lectura de los datos que la web incrusta en sus páginas, llamadas JSON, caché breve y errores |
| `src/fetch.ts`                      | Perfil y vídeo (HTML), categorías y vídeos de «Explorar», directos                                                                   |
| `src/delegate.ts`                   | Con `TIKTOK_DELEGATE_URL`, lo que necesita navegador se pide a otra instancia de la app (la del host; ver el README raíz)            |
| `src/account.ts`                    | Lo que necesita las firmas de la web: vídeos de un perfil, comentarios, relacionados y búsqueda, leídos en un Chrome sin pantalla    |
| `src/map.ts`                        | Conversión al JSON limpio que devuelve la API                                                                                        |
| `src/api.ts`                        | Sus endpoints, declarados con `defineApi` (`@social-apis/core/server`): rutas, parámetros, catálogo de `GET /api/tiktok`             |
| `src/types.ts` / `src/api-types.ts` | Tipos de los datos de TikTok / del JSON de la API                                                                                    |

## Endpoints

Todos admiten `?raw=1` para la respuesta original de TikTok.

| Endpoint                                                      | Cómo              | Qué devuelve                                                                                                                                                                                                 |
| ------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/tiktok/users/:username`                             | HTML              | Perfil: nombre, bio, enlace, avatar, verificación, seguidores, siguiendo, me gusta, nº de vídeos, si es privado y si está en directo                                                                         |
| `GET /api/tiktok/users/:username/videos?page=1-20`            | Chrome            | Una página de vídeos del perfil (unos 25), con el fijado marcado. La pestaña del perfil queda abierta 5 min: la página siguiente es bajar un poco más en ella                                                |
| `GET /api/tiktok/videos/:id`                                  | HTML              | Vídeo: descripción, autor, estadísticas (reproducciones, me gusta, comentarios, compartidos, guardados), duración, portada, fotos (carruseles), música, hashtags, subtítulos, ubicación y si es anuncio o IA |
| `GET /api/tiktok/videos/:id/media`                            | HTML + CDN        | El MP4 del vídeo, admite `Range`. El CDN de TikTok solo lo da con las cookies de la visita que dio su URL y su `referer`, así que pasa por el servidor                                                       |
| `GET /api/tiktok/videos/:id/comments`                         | Chrome            | Los primeros ~20 comentarios y el total                                                                                                                                                                      |
| `GET /api/tiktok/videos/:id/related`                          | Chrome            | Vídeos relacionados                                                                                                                                                                                          |
| `GET /api/tiktok/explore/categories`                          | JSON              | Categorías de «Explorar»                                                                                                                                                                                     |
| `GET /api/tiktok/explore?category=120`                        | JSON              | Vídeos populares de una categoría; cada llamada trae otros (sin caché)                                                                                                                                       |
| `GET /api/tiktok/live`                                        | JSON              | Directos en emisión que TikTok sugiere a un visitante                                                                                                                                                        |
| `GET /api/tiktok/search?q=&type=top\|videos\|users&pages=1-3` | Chrome con cuenta | **Con cuenta.** Búsqueda de vídeos y usuarios. Sin cuenta: 412 `account_required`                                                                                                                            |

## Cómo funciona

- **HTML**: las páginas `tiktok.com/@usuario` y `tiktok.com/@/video/<id>` traen sus datos en
  `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">` (`webapp.user-detail`, `webapp.video-detail`).
  Cualquier autor vale en la URL del vídeo: TikTok lo busca por el id.
- **JSON**: `/api/explore/*` y `webcast.tiktok.com/webcast/feed/` responden sin las firmas de la web
  (`X-Bogus`, `X-Gnarly`, `msToken`); solo piden la cookie de visitante `ttwid`, que TikTok da al
  abrir cualquier página y se renueva cada 6 h o cuando deja de aceptarla.
- **Chrome**: el resto de la API (`/api/post/item_list/`, `/api/comment/list/`,
  `/api/related/item_list/`, `/api/search/*`) responde vacío sin esas firmas. No se reimplementan:
  un Chrome sin pantalla abre la página como una persona y lee las respuestas que pide la propia web
  (`withVisitor` / `withAccount` de `@social-apis/browser`). Para los comentarios pulsa el botón de
  comentarios. Usa un perfil anónimo, o la cuenta de TikTok si hay una conectada. Tarda unos 5 s por
  consulta y las respuestas se guardan 30 min.
- La búsqueda necesita sesión: sin ella la web de TikTok muestra «Hubo un problema».
- **Captchas**: TikTok pide a veces un captcha al Chrome del servidor (en Docker, a partir del
  segundo perfil seguido). No se resuelve ni se esquiva: la API responde 503 `captcha` y la web lo
  explica. Para que salgan poco, la app pide poco y despacio:
  - deja al menos 6 s entre dos páginas abiertas en Chrome (perfiles, vídeos, búsquedas);
  - guarda 30 min los vídeos, comentarios, relacionados y búsquedas ya leídos;
  - la pestaña del perfil queda abierta 5 min, así que seguir bajando no lo abre otra vez;
  - la web solo pide más al hacer scroll de verdad, nunca encadena páginas sola;
  - tras un captcha, ese tipo de consulta (vídeos de perfiles, páginas de vídeo o búsqueda) no abre
    páginas en 10 min y responde 503 `captcha` al momento; los otros tipos siguen.
- Los vídeos se reproducen desde `/media`: el reproductor oficial (`/player/v1`, `/embed/v2`) solo
  muestra «Mira este vídeo en TikTok».

## Sin hacer

- Páginas de música (`/music/…`) y hashtags (`/tag/…`): sin sesión llegan sin datos.
- `discover/<tema>` solo trae el título del tema; sus vídeos van firmados.
- Dramas (`/api/drama/*`): las categorías responden, la lista pide campos que no se han analizado.
