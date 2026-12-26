# @social-apis/threads

Cliente no oficial de Threads: lo usa la API (`apps/api`) bajo `/api/threads` y la web importa sus tipos desde `@social-apis/threads/apiTypes`.

| Fichero                | Contenido                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `src/queries.ts`       | Consultas GraphQL persistidas (`doc_id` y _provided variables_)                                                           |
| `src/queries<Área>.ts` | Las consultas de cada área (`Profile`, `ProfileTabs`, `Post`, `Search`), que `queries.ts` junta                           |
| `src/client.ts`        | Token `lsd`, llamadas GraphQL a threads.com, caché breve y errores                                                        |
| `src/fetch.ts`         | Perfiles (por @nombre), posts, búsqueda y tags: datos crudos de Threads                                                   |
| `src/map.ts`           | Conversión de las respuestas de Threads al JSON simplificado                                                              |
| `src/api.ts`           | Sus endpoints, declarados con `defineApi` (`@social-apis/core/server`): rutas, parámetros, catálogo de `GET /api/threads` |
| `src/types.ts`         | Tipos de las respuestas de Threads                                                                                        |
| `src/apiTypes.ts`      | Tipos del JSON que devuelven los endpoints                                                                                |

## Endpoints

| Endpoint                                     | Descripción                                                                              |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `GET /api/threads`                           | Catálogo de endpoints, con parámetros y ejemplos                                         |
| `GET /api/threads/users/:username`           | Perfil por nombre de usuario                                                             |
| `GET /api/threads/users/:username/threads`   | Pestaña «Hilos»                                                                          |
| `GET /api/threads/users/:username/replies`   | Pestaña «Respuestas»: respuestas del usuario con el post al que responden                |
| `GET /api/threads/users/:username/media`     | Pestaña «Multimedia»: hilos con foto o vídeo                                             |
| `GET /api/threads/users/:username/reposts`   | Pestaña «Reposts»: hilos reposteados y cuándo                                            |
| `GET /api/threads/users/:username/interests` | Temas que el usuario muestra en su perfil                                                |
| `GET /api/threads/users/:username/links`     | Enlaces de la bio                                                                        |
| `GET /api/threads/posts/:code`               | Un post, por ID o por el código de su URL (`/@user/post/DhJACmWiP3Y`)                    |
| `GET /api/threads/posts/:code/replies`       | Respuestas a un post                                                                     |
| `GET /api/threads/posts/:code/parents`       | Posts por encima de una respuesta, de la raíz al padre directo                           |
| `GET /api/threads/posts/:code/related`       | Hilos relacionados de otros autores                                                      |
| `GET /api/threads/search?q=&sort=`           | Búsqueda de hilos por palabra clave (ver «Más resultados»)                               |
| `GET /api/threads/search/users?q=`           | Búsqueda de perfiles                                                                     |
| `GET /api/threads/search/tags?q=`            | Sugerencias de tags (autocompletado)                                                     |
| `GET /api/threads/tags/:tag?sort=`           | Página de un tag, como `threads.com/tag/otan`: contadores e hilos (ver «Más resultados») |
| `GET /api/threads/tags/:tag/profiles`        | Perfiles relacionados con el tag (pestaña «Perfiles»)                                    |

Sin sesión iniciada Threads solo devuelve la primera página de cada lista: no hay paginación.

Todos los endpoints devuelven un JSON simplificado. Con `?raw=1` devuelven la respuesta GraphQL de Threads tal cual.

Los posts tienen siempre el mismo formato (abajo, dentro de `threads`). Según el endpoint llevan además:

- `in_reply_to` (búsquedas, tags, relacionados, pestaña «Respuestas»): el post al que responde, si es una respuesta.
- `continuation` (pestañas «Hilos» y «Multimedia», respuestas a un post): los posts encadenados debajo en el mismo hilo.

```jsonc
// GET /api/threads/tags/otan
{
  "tag": "otan",
  "url": "https://www.threads.com/tag/otan",
  "total_threads": "682K",   // null si Threads no lo muestra (p. ej. tags con tildes o ñ)
  "recent_threads": "1.1K",
  "is_valid": true,
  "is_sensitive": false,
  "threads": [{
    "id": "…", "code": "…", "url": "https://www.threads.com/@user/post/…",
    "text": "…", "created_at": "2025-12-10T16:09:24.000Z", "language": null,
    "author": { "id": "…", "username": "…", "is_verified": false, "profile_pic_url": "…" },
    "likes": 1011, "replies": 648, "reposts": 177, "quotes": 4, "shares": 197,
    "media": [{ "type": "image" | "video", "url": "…", "thumbnail_url": "…", "width": 1920, "height": 1080 }],
    "link": { "url": "…", "title": "…", "image_url": "…" } | null,
    "in_reply_to": { /* el post al que responde, mismo formato */ } | null
  }]
}
```

Errores: `400` si falta un parámetro o el ID del post no es válido, `404` si el usuario o el post no existen y `502` si Threads devuelve un error.

## Más resultados en búsquedas y tags

Sin sesión, Threads no pagina: cada pestaña («Destacados» y «Recientes») devuelve una sola
página de 10-20 hilos, sin cursor. Para sacar más, la API pide varias pestañas en paralelo
y las junta sin duplicados:

| `sort`              | `/search`                                                     | `/tags/:tag`                     |
| ------------------- | ------------------------------------------------------------- | -------------------------------- |
| `all` (por defecto) | destacados y recientes, como texto y como tag (unos 45 hilos) | destacados y recientes (unos 25) |
| `top`               | solo destacados                                               | solo destacados                  |
| `recent`            | solo recientes                                                | solo recientes                   |

Cada hilo trae `found_in` con las pestañas donde apareció (`top`, `recent`, `tag_top`,
`tag_recent`), y la respuesta incluye `sources` con cuántos dio cada una. Con `?raw=1` y
varias pestañas se devuelve un objeto con la respuesta original de cada una.

## Cómo funciona

Las peticiones van a `https://www.threads.com/api/graphql` como lo hace la web sin sesión iniciada:

1. Se lee un token `lsd` de una página pública de Threads. Se guarda 30 minutos y se renueva si una petición falla.
2. Se envía la consulta persistida (`doc_id`) junto con sus variables y las _provided variables_ de Relay (`__relay_internal__pv__*`), todas a `false`.

Meta cambia los `doc_id` y la lista de _provided variables_ cada vez que despliega la web. Cuando una consulta empiece a fallar con `missing_required_variable_value` o `GraphQLError`, hay que actualizar su `src/queries<Área>.ts`: los valores están en el módulo `<NombreConsulta>.threads.graphql` de los bundles JS de threads.com.
