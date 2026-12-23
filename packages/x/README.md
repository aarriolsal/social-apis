# @social-apis/x

Lectura de X (Twitter) **sin iniciar sesión**: perfiles, posts y comunidades públicas.

| Archivo                             | Qué hace                                                                                                            |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `src/client.ts`                     | Token de invitado, llamadas GraphQL a `api.x.com`, caché breve y errores                                            |
| `src/queries.ts`                    | Consultas persistidas que la web usa sin sesión y sus _provided variables_                                          |
| `src/fetch.ts`                      | Perfil, posts del perfil, post con conversación, comunidad y sus posts                                              |
| `src/map.ts`                        | Conversión al JSON limpio que devuelve la API                                                                       |
| `src/search.ts`                     | «Búsqueda» de perfiles por @nombre exacto                                                                           |
| `src/api.ts`                        | Sus endpoints, declarados con `defineApi` (`@social-apis/core/server`): rutas, parámetros, catálogo de `GET /api/x` |
| `src/types.ts` / `src/api-types.ts` | Tipos de los datos de X / del JSON de la API                                                                        |

## Endpoints

Todos admiten `?raw=1` para la respuesta original de X.

| Endpoint                                                                      | Qué devuelve                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/x`                                                                  | Catálogo de endpoints                                                                                                                                                                                                                                                                                                                            |
| `GET /api/x/users/:username`                                                  | Perfil: nombre, bio, web, ubicación, avatar, banner, seguidores, seguidos, nº de posts y de multimedia, verificación, categoría y fecha de alta                                                                                                                                                                                                  |
| `GET /api/x/users/:username/posts?sort=recent\|top`                           | Los 5 últimos posts originales (`recent`) o los 5 con más likes (`top`), y el fijado aparte                                                                                                                                                                                                                                                      |
| `GET /api/x/search/users?q=`                                                  | Perfiles cuyo @nombre es lo escrito (tal cual, sin espacios o con `_`)                                                                                                                                                                                                                                                                           |
| `GET /api/x/search?q=&type=top\|latest\|people\|media&pages=`                 | **Con cuenta.** Búsqueda de posts o personas, con la sintaxis de X. Necesita una cuenta de X conectada (ver `packages/browser`): se hace en su Chrome sin ventana, abriendo `x.com/search` y leyendo la respuesta de la API, así que X firma la petición. Sin cuenta: 412 `account_required`                                                     |
| `GET /api/x/users/:username/highlights?cursor=`                               | Posts destacados del perfil, 20 por página con `next_cursor`. La web pide login para esta pestaña; la API la sirve sin sesión (`UserHighlightsTweets`, 50 / 15 min).                                                                                                                                                                             |
| `GET /api/x/trending?period=day\|week\|month&lang=es&place=&topic=`           | Unos 20-25 posts en tendencia (`GlobalTrendingTimelineLoggedOut`, 200 / 15 min). El idioma (`x-twitter-client-language`) elige también la región; `place` (código de país) da las de ese país, y `topic` los posts en tendencia sobre una palabra o #tag (`GlobalTrendingSearchTimelineLoggedOut`). Sin paginación; `period=hour` da error en X. |
| `GET /api/x/trending/places?lang=es`                                          | Los 68 países con tendencias propias (la lista de la web) y su código para `place`                                                                                                                                                                                                                                                               |
| `GET /api/x/posts/:id`                                                        | Post: texto completo (también los largos), métricas (likes, reposts, respuestas, citas, guardados, visualizaciones), fotos y vídeos, tarjeta del enlace, post citado, los posts a los que responde (`parents`) y unas pocas respuestas (`reply_list`)                                                                                            |
| `GET /api/x/communities/:id`                                                  | Comunidad: descripción, tema, nº de miembros, creador, algunos miembros y reglas                                                                                                                                                                                                                                                                 |
| `GET /api/x/communities/:id/posts`                                            | Los 20 posts destacados (más gustados) de la comunidad                                                                                                                                                                                                                                                                                           |
| `GET /api/x/communities/:id/media`                                            | Los últimos posts con fotos o vídeos de la comunidad (hasta 30, sin cursor)                                                                                                                                                                                                                                                                      |
| `GET /api/x/posts/:id/article`                                                | El artículo que publica un post: título, portada, autor y texto por bloques (párrafos, títulos, listas, citas, imágenes, enlaces)                                                                                                                                                                                                                |
| `GET /api/x/broadcasts/:id`                                                   | Un directo de vídeo (`/i/broadcasts/<id>`), en emisión o grabado: título, estado, espectadores y `stream_url`, una lista HLS que el navegador reproduce sin cookies. Sale de la API REST antigua (`/1.1/broadcasts/show.json` y `/1.1/live_video_stream/status`)                                                                                 |
| `GET /api/x/spaces/:id`                                                       | Un Space (`/i/spaces/<id>`): título, estado, anfitrión, fotos de ponentes y oyentes. Sin sesión X no da los nombres de los ponentes ni el audio                                                                                                                                                                                                  |
| `GET /api/x/sports/nba/games` · `/sports/nfl/games` · `/sports/nfl/standings` | Partidos de la NBA y la NFL de estos días, con marcador, y la clasificación de la NFL                                                                                                                                                                                                                                                            |

## Cómo funciona

La web de X, para un visitante sin sesión, pide un **token de invitado** a
`POST https://api.x.com/1.1/guest/activate.json` (con el bearer público de su JavaScript) y con él
llama a `GET https://api.x.com/graphql/<id>/<consulta>?variables=…`. Las consultas son
_persistidas_: X conoce su texto por el `id`, y solo se envían las variables. No hace falta la
cabecera anti-bots `x-client-transaction-id` ni cookies.

| Consulta                                                                             | Uso                                              |
| ------------------------------------------------------------------------------------ | ------------------------------------------------ |
| `UserByScreenName`                                                                   | Perfil                                           |
| `UserOriginalsTimeline` (`sortByMostLiked`)                                          | Posts del perfil                                 |
| `TweetResultByRestId` / `TweetDetail`                                                | Post / conversación                              |
| `CommunityByRestId` / `communityTimelineRankedQuery` / `communityTimelineMediaQuery` | Comunidad / sus posts destacados / su multimedia |
| `GlobalTrendingTimelineLoggedOut` / `GlobalTrendingSearchTimelineLoggedOut`          | Tendencias (por idioma o país) / por tema        |
| `articleReaderModeByTweetIdQuery`                                                    | Artículos                                        |
| `AudioSpaceById`                                                                     | Spaces                                           |
| `NBASchedule` / `NBATeams` / `NFLSchedule` / `NFLStandings`                          | Deportes                                         |

Los ids de estas consultas cambian cuando X publica una versión nueva de su web (los viejos
siguen valiendo un tiempo). Para actualizarlos: buscar `params:{id:`…`,name:`<consulta>``
en los JS de `abs.twimg.com/x-web/` que carga `x.com`.

El token se guarda 2 horas y se renueva solo si X lo rechaza o lo agota. Las respuestas se
guardan 2 minutos en memoria.

## Límites sin sesión

- **Sin búsqueda, explorar ni hashtags** (las tendencias sí, ver `/trending`): redirigen al login (la búsqueda sí funciona con una cuenta conectada). Las demás consultas
  del JavaScript (usuarios por ID, timeline de vídeos…) responden 404 vacío a un invitado.
- **5 posts por perfil**, sin paginación (aunque se pidan más). Tampoco hay pestañas de
  respuestas, multimedia o destacados.
- **Unas 3 respuestas por post**, con cualquier orden. Las citas y reposts piden sesión.
- **20 posts por comunidad**, solo los destacados y sin cursor: la pestaña «Más reciente»
  (`communityTimelineQuery`) llega vacía sin sesión, y `rankingMode: Recency` se ignora.
  Las comunidades solo se abren por ID o enlace.
- Listas, notas de la comunidad y embeds (`cdn.syndication.twimg.com`) no funcionan sin sesión.
  Tampoco seguidores, me gusta, Explorar, noticias, búsqueda de Spaces o listados de directos:
  de las ~600 consultas de la web, solo unas 65 responden a un invitado. Las tendencias de IA
  (`AiTrendByRestId`), el historial de ediciones y los posts con respuestas de un perfil
  (`UserTweets`) responden, pero vacíos.
- Límites por token cada 15 minutos: 150 perfiles, 250 timelines de perfil, 300 conversaciones,
  500 posts, 50 timelines de comunidad. Si X limita, la API responde **503** («prueba más tarde»).
