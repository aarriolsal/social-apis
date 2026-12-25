# @social-apis/instagram

Cliente de la web pública de Instagram (sin sesión) y sus rutas Hono, montadas en
`/api/instagram` por `apps/api`.

| Archivo            | Contenido                                                                                                                   |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `src/client.ts`    | Descarga de páginas, extracción de los datos incrustados, caché y errores                                                   |
| `src/fetch.ts`     | Perfil, post, página popular, cuentas similares, reels relacionados y ubicaciones                                           |
| `src/graphql.ts`   | Consultas a `/api/graphql` (paginación y respaldo cuando una página llega sin datos)                                        |
| `src/map.ts`       | Conversión al JSON limpio que devuelve la API                                                                               |
| `src/api.ts`       | Sus endpoints, declarados con `defineApi` (`@social-apis/core/server`): rutas, parámetros, catálogo de `GET /api/instagram` |
| `src/types.ts`     | Tipos de los datos de Instagram                                                                                             |
| `src/api-types.ts` | Tipos del JSON que devuelven los endpoints                                                                                  |

## Endpoints

| Endpoint                                          | Descripción                                                                                                                                                                                 |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/instagram`                              | Catálogo de endpoints, con parámetros y ejemplos                                                                                                                                            |
| `GET /api/instagram/users/:username`              | Perfil (bio, enlaces, seguidores, destacadas) y sus 12 últimas publicaciones                                                                                                                |
| `GET /api/instagram/users/:username/posts?after=` | Posts del perfil de 12 en 12: sin `after`, la primera tanda; con el `posts_cursor` del perfil o el `next_cursor` de la tanda anterior, la siguiente                                         |
| `GET /api/instagram/users/:username/reels?after=` | Solo los reels del perfil (su pestaña «Reels»), de 12 en 12, con reproducciones, me gusta y comentarios                                                                                     |
| `GET /api/instagram/users/:username/similar`      | Cuentas similares («Sugerencias para ti»), unas 15                                                                                                                                          |
| `GET /api/instagram/search/users?q=`              | Búsqueda de perfiles por nombre o palabra clave, a través de Threads (ver abajo)                                                                                                            |
| `GET /api/instagram/posts/:code`                  | Post o reel por código de URL (`/p/<código>/`, `/reel/<código>/`) o ID numérico: medios, likes, comentarios, audio, temas, ubicación, personas etiquetadas, coautores y más posts del autor |
| `GET /api/instagram/posts/:code/comments?after=`  | Más comentarios, de 10 en 10, tras los que trae el post (`after`: su `comments_cursor`, luego `next_cursor`)                                                                                |
| `GET /api/instagram/posts/:code/related?after=`   | Los reels que siguen a uno en el visor de reels (primero del mismo autor, luego de otros), de 8 en 8 con `next_cursor`                                                                      |
| `GET /api/instagram/locations/:id`                | Página `instagram.com/explore/locations/<id>/`: nombre, categoría, nº de publicaciones, coordenadas, dirección y unas 15 publicaciones destacadas                                           |
| `GET /api/instagram/popular/:keyword`             | Página `instagram.com/popular/<tema>/`: unos 25 reels más vistos (con reproducciones, likes y fecha), descripción del tema y búsquedas relacionadas                                         |

Todos aceptan `?raw=1` para devolver los datos de Instagram sin transformar. Un perfil,
post o tema que no existe devuelve 404.

## Cómo funciona

Sin sesión, el endpoint GraphQL de Instagram (`/graphql/query`) responde
`401 Please wait a few minutes` a cualquier cliente que no sea la propia web, incluso
con el token LSD y el CSRF. En cambio, las páginas públicas traen ya resuelto el
resultado de sus consultas Relay dentro del HTML:

```
["RelayPrefetchedStreamCache","next",[],["adp_<Consulta>RelayPreloader_<id>",{"__bbox":{"result":{"data":…}}}]]
```

Así que la API pide la página como un navegador (con las cabeceras de navegación
`sec-fetch-*`) y lee esos bloques:

| Página                     | Consulta incrustada                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------ |
| `/<usuario>/`              | `PolarisLoggedOutDesktopWWWProfileRootContentQuery` y `…ProfilePostsTabContentQuery` |
| `/p/<código>/`             | `PolarisLoggedOutDesktopWWWPostRootContentQuery`                                     |
| `/popular/<tema>/`         | `PolarisLoggedOutPopularSearchPageQuery`                                             |
| `/explore/locations/<id>/` | `PolarisExploreLocationsContainerQuery` y `PolarisLocationPageTabContentQuery`       |

### Paginación: `/api/graphql`

Para cargar más al hacer scroll, la web sin sesión llama a `POST /api/graphql` (ojo: no
`/graphql/query`, que es el de la app con sesión y responde 401). Solo necesita lo que da
una visita a cualquier página: el token LSD del HTML y la cookie `csrftoken`
(`src/graphql.ts`). Consultas que usa la API:

| Consulta                                                                   | `doc_id`                              | Para qué                                                                                                    |
| -------------------------------------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `PolarisLoggedOutPopularSearchPagePaginationQuery`                         | 30443181118616883                     | Más reels de un tema (rejilla, con reproducciones)                                                          |
| `PolarisLoggedOutPopularSearchChainingReelModalQuery` y `…PaginationQuery` | 29067414689606158 / 29140834122225138 | La cadena de reels al abrir uno (trae likes, comentarios y fecha)                                           |
| `PolarisLoggedOutDesktopWWWPostCommentsPaginationQuery`                    | 29066632289630283                     | Más comentarios de un post (por su id numérico), de 10 en 10                                                |
| `PolarisLoggedOutDesktopWWWProfileReelsTabContentQuery`                    | 30218390884417269                     | Los reels de un perfil (la página `/<usuario>/reels/` la trae ya hecha; con `after`, las siguientes tandas) |
| `PolarisLoggedOutDesktopWWWProfilePostsTabContentQuery`                    | 29483846714553007                     | Más posts de un perfil, de 12 en 12                                                                         |
| `PolarisAYMLFollowChainingListLoggedOutQuery`                              | 26772329349085526                     | Cuentas similares de un perfil (`owner_id`: su ID numérico)                                                 |
| `PolarisLoggedOutDesktopWWWClipsContainerQuery`                            | 40730050106638418                     | Reels relacionados (`chaining_mode: SAME_AUTHOR_UNCONNECTED_FALLBACK`)                                      |

`/popular/:keyword` junta la página, su paginación y la cadena: unos 25 reels (Instagram
no da más). Si Instagram rechaza las páginas extra, devuelve los 12 de la página y lo
indica en `incomplete`.

Límites de no tener sesión:

- Los comentarios con GIF no tienen texto: van con `gif_url` (la copia del GIF en Instagram).
- Los comentarios siguen página a página solo si el post trae cursor: en los que tienen pocos, Instagram dice `has_next_page: false` aunque su total sea mayor (cuenta también las respuestas).
- Ubicaciones: solo las ~15 publicaciones de la página. `/api/graphql` responde siempre «Rate limit exceeded»
  a las consultas de ubicaciones sin sesión, así que no hay paginación.
- Sin sesión no hay respuestas a comentarios, páginas de audio con datos ni contenido de las historias destacadas.
- Sin subtítulos de los vídeos: sin sesión, el manifiesto DASH de un reel (`video_dash_manifest`) solo tiene pistas de vídeo y audio, y no hay otro campo con ellos.
- Cuando Instagram limita la IP («Rate limit exceeded» o 401), la API responde **503** («prueba más tarde»),
  nunca un falso 404.
- **Sin buscador propio**: la página de búsqueda redirige al login, `/web/search/topsearch/`
  ya no existe (404) y `/explore/tags/<tag>/` redirige a `/popular/<tag>/`. Por eso:
  - Los perfiles se buscan en Threads (`/search/users`): cada cuenta de Threads es una
    cuenta de Instagram con el mismo nombre. Solo encuentra a quien tiene perfil en
    Threads, y algún resultado puede no tener perfil público en Instagram (404 al abrirlo).
  - Para contenido, `/popular/<tema>/` hace de búsqueda por tema (12 reels).
- Las publicaciones de la rejilla del perfil no traen likes ni fecha; el post completo sí.
- Instagram limita las visitas por IP. Las páginas se guardan 5 minutos en memoria y las
  peticiones simultáneas a la misma página comparten una sola descarga. Si Instagram
  redirige al login, la API responde 503.
- Las URLs de imágenes y vídeos del CDN están firmadas y caducan al cabo de unos días.
