# @social-apis/x

Lectura de X (Twitter) **sin iniciar sesión**: perfiles, posts y comunidades públicas.

| Archivo | Qué hace |
|---|---|
| `src/client.ts` | Token de invitado, llamadas GraphQL a `api.x.com`, caché breve y errores |
| `src/queries.ts` | Consultas persistidas que la web usa sin sesión y sus *provided variables* |
| `src/fetch.ts` | Perfil, posts del perfil, post con conversación, comunidad y sus posts |
| `src/map.ts` | Conversión al JSON limpio que devuelve la API |
| `src/search.ts` | «Búsqueda» de perfiles por @nombre exacto |
| `src/routes.ts` | Router Hono con los endpoints |
| `src/endpoints.ts` | Catálogo de endpoints para el explorador de la web (`GET /api/x`) |
| `src/types.ts` / `src/api-types.ts` | Tipos de los datos de X / del JSON de la API |

## Endpoints

Todos admiten `?raw=1` para la respuesta original de X.

| Endpoint | Qué devuelve |
|---|---|
| `GET /api/x` | Catálogo de endpoints |
| `GET /api/x/users/:username` | Perfil: nombre, bio, web, ubicación, avatar, banner, seguidores, seguidos, nº de posts y de multimedia, verificación, categoría y fecha de alta |
| `GET /api/x/users/:username/posts?sort=recent\|top` | Los 5 últimos posts originales (`recent`) o los 5 con más likes (`top`), y el fijado aparte |
| `GET /api/x/search/users?q=` | Perfiles cuyo @nombre es lo escrito (tal cual, sin espacios o con `_`) |
| `GET /api/x/search?q=&type=top\|latest\|people\|media&pages=` | **Con cuenta.** Búsqueda de posts o personas, con la sintaxis de X. Necesita una cuenta de X conectada (ver `packages/browser`): se hace en su Chrome sin ventana, abriendo `x.com/search` y leyendo la respuesta de la API, así que X firma la petición. Sin cuenta: 412 `account_required` |
| `GET /api/x/users/:username/highlights?cursor=` | Posts destacados del perfil, 20 por página con `next_cursor`. La web pide login para esta pestaña; la API la sirve sin sesión (`UserHighlightsTweets`, 50 / 15 min). |
| `GET /api/x/trending?period=day\|week\|month&lang=es` | Unos 20-25 posts en tendencia (`GlobalTrendingTimelineLoggedOut`, 200 / 15 min). El idioma (`x-twitter-client-language`) elige también la región. Sin paginación; `period=hour` da error en X. |
| `GET /api/x/posts/:id` | Post: texto completo (también los largos), métricas (likes, reposts, respuestas, citas, guardados, visualizaciones), fotos y vídeos, tarjeta del enlace, post citado, los posts a los que responde (`parents`) y unas pocas respuestas (`reply_list`) |
| `GET /api/x/communities/:id` | Comunidad: descripción, tema, nº de miembros, creador, algunos miembros y reglas |
| `GET /api/x/communities/:id/posts` | Los 20 posts destacados (más gustados) de la comunidad |

## Cómo funciona

La web de X, para un visitante sin sesión, pide un **token de invitado** a
`POST https://api.x.com/1.1/guest/activate.json` (con el bearer público de su JavaScript) y con él
llama a `GET https://api.x.com/graphql/<id>/<consulta>?variables=…`. Las consultas son
*persistidas*: X conoce su texto por el `id`, y solo se envían las variables. No hace falta la
cabecera anti-bots `x-client-transaction-id` ni cookies.

| Consulta | Uso |
|---|---|
| `UserByScreenName` | Perfil |
| `UserOriginalsTimeline` (`sortByMostLiked`) | Posts del perfil |
| `TweetResultByRestId` / `TweetDetail` | Post / conversación |
| `CommunityByRestId` / `communityTimelineRankedQuery` | Comunidad / sus posts destacados |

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
- Límites por token cada 15 minutos: 150 perfiles, 250 timelines de perfil, 300 conversaciones,
  500 posts, 50 timelines de comunidad. Si X limita, la API responde **503** («prueba más tarde»).
