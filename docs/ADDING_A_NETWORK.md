# Añadir una red social

Una red son dos piezas: un **paquete** con su cliente y sus rutas (`packages/<red>`) y una
**carpeta en la web** con sus páginas y su definición (`apps/web/src/networks/<red>`). El
resto de la aplicación (menú, rutas, inicio, «Siguiendo», buscadores, búsqueda general,
tendencias, directos, cuentas, Archivo, Recolección, explorador de la API, descargas) se
construye sola a partir de esas dos piezas.

En los ejemplos la red se llama `mastodon`; cámbialo por el id de la tuya (minúsculas, sin
espacios: es parte de las URL `/mastodon/...` y `/api/mastodon/...`).

## 1. Generarla

```sh
bun run new-network mastodon --type text --url https://mastodon.social --example Gargron
```

`--type` es el **tipo de red**, que da forma a sus páginas de perfil y de post:

- `media`: redes de fotos y vídeos (Instagram, TikTok). El perfil es una rejilla de
  miniaturas (`grid: 'square'`, tres por fila, o `'portrait'`, altas) y el post enseña su foto
  o vídeo grande, con los comentarios al lado.
- `text`: redes de posts para leer (X, Threads, Telegram), la opción por defecto. El perfil es
  una lista de posts enteros y el post sale debajo de los que responde (la conversación, unida
  por una línea), con sus respuestas al lado.

Opciones: `--name`, `--color` (`#rrggbb`), `--tagline`, `--url` (su web: de ahí salen su dominio y
el servidor de sus fotos), `--example` (un @usuario para los atajos) y `--account <dominio>` si
tiene cuenta (el dominio de sus cookies). Si la red estaba en «Próximamente», toma de ahí su
nombre, color y descripción, y la quita de esa lista.

Crea, a partir de `scripts/network-template`:

- `packages/mastodon`: el paquete completo (cliente, endpoints de perfil, posts, un post y
  búsqueda de perfiles, lo que se guarda en el Archivo, su servicio, tests y README).
- `apps/web/src/networks/mastodon`: su definición (con su tipo), rutas de la API, enlaces,
  buscador, «Siguiendo» y lo que enseñan su perfil y sus posts (`pages.ts`).

Y la registra donde se listan las redes, cada una en un único sitio:

| Dónde                                | Qué                                                                                    |
| ------------------------------------ | -------------------------------------------------------------------------------------- |
| `packages/networks` (`src/index.ts`) | `NETWORK_APIS`: la pasarela, los servicios, las descargas y los trabajos salen de aquí |
| `apps/web/src/networks/index.ts`     | `DEFINITIONS`, en el orden del menú                                                    |
| `apps/web/package.json`              | la dependencia (la web importa sus `api-types`)                                        |
| `docker-compose.yml`                 | su servicio (la pasarela lo encuentra por su nombre: `NETWORK_SERVICE_URL`)            |
| `apps/web/src/networks/upcoming.ts`  | la quita de «Próximamente»                                                             |
| con `--account`                      | `packages/accounts/src/networks.ts` y los permisos de la extensión                     |

El puerto de su servicio (el siguiente libre) y sus servidores de fotos y vídeos van en su
propio `defineApi` (`port`, `mediaHosts`); el `Dockerfile` copia todos los paquetes solo.

Lo generado compila, pasa los tests y ya sale en la app, pero sus peticiones son un ejemplo.

## 2. Rellenarla

Lo que queda es lo propio de la red:

| Fichero (`packages/mastodon/src`) | Qué hay que poner                                                                                     |
| --------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `fetch.ts`                        | Las peticiones que hace su web (una función por recurso: los datos **crudos**, o `null` si no existe) |
| `types.ts`                        | La forma de lo que responde                                                                           |
| `map.ts`                          | De lo crudo a la forma de la API (`api-types.ts` saca de aquí los tipos que usa la web)               |
| `api.ts`                          | Sus endpoints, si tiene más (tendencias, etiquetas, comentarios…)                                     |
| `store.ts`                        | Si cambian los campos: sus posts y perfiles en el formato común del Archivo                           |
| `client.ts`, `consts.ts`          | Cabeceras, token o sesión (`renewable`), tiempos                                                      |
| `../README.md`                    | Sus endpoints, límites y de dónde sale cada dato                                                      |

Y su icono en `apps/web/public/networks/mastodon.png` (128×128, sacado de su propia web) si no
estaba ya. Con `--account`, sus cookies de sesión y cómo comprobarla en
`packages/accounts/src/networks.ts`.

Las piezas comunes están en `@social-apis/core/server`:

- `defineApi({ id, endpoints })` y `endpoint({...})`: cada endpoint dice su ruta, grupo y
  resumen (para el explorador), sus parámetros (`param.path`, `param.query`, `param.optional`,
  `param.oneOf`, `param.int`: se validan antes de llamar a la red), cómo cargar (`load`) y cómo
  mapear (`map`). Con eso ya tiene `?raw=1` (lo cargado, sin mapear), 404 si `load` o `map`
  devuelven `null` o si un parámetro de ruta no puede existir, 400 si una opción no es válida,
  y su entrada en el catálogo de `GET /api/mastodon`.
  Los textos del catálogo (grupo, resumen, descripciones; también los de `collect` e `index`)
  se escriben en español y la web los enseña en inglés con `apps/web/src/locales/server.en.json`
  (clave: el texto en español); el test de `packages/networks` falla si falta alguno.
- `NetworkError`: el error de la red con `code` (`upstream`, `rate_limited`, `login_required`,
  `captcha`). El servidor lo traduce igual para todas (502, o 503 si limita).
- `createCache({ ttlMs, size })` (respuestas, compartiendo las peticiones en curso) y
  `renewable(create, ttlMs)` (un token o sesión que caduca y se renueva si la red lo rechaza).

`defineApi` recibe además:

- `port` y `mediaHosts`: el puerto de su servicio en este ordenador y los dominios de sus fotos
  y vídeos (y sus subdominios): solo de ahí descarga «Descargar».
- `refresh`: para que los trabajos en segundo plano mantengan al día lo que se sigue de la red,
  por cada tipo de cosa seguible, las rutas que hay que pedir
  (`refresh: { profile: (key) => [`/users/${key}`, `/users/${key}/posts`] }`).
- `collect`: lo que se puede recoger con horario en **Recolección** sin ser algo seguido
  (tendencias, una búsqueda): su etiqueta, sus parámetros (con opciones o texto), las rutas para
  unos valores y un nombre corto (ver X o TikTok). Solo lo que se lee sin cuenta: nada se ejecuta
  solo en él. La excepción es `search` (un parámetro, `q`): es lo que usan los **temas** de
  Recolección (la misma búsqueda en cada red que la tenga). Si la red solo busca con cuenta, va
  con `account: true`, y un tema la usa solo si el usuario la elige a mano.
- `postPath`: si una publicación guardada se puede pedir sola, su ruta a partir de su id y su
  enlace (`/posts/:id`, con 404 cuando ya no existe): así el trabajador nota las que borra un
  perfil seguido.
- `index` (con `backfill`): si la red puede crecer sola un índice de perfiles (Telegram: canales
  públicos que se leen con su historial para buscarlos en el Archivo). Dice su título y cómo se
  llama un elemento en Recolección, cómo leer un nombre o enlace escrito (`parse`), si uno
  encontrado entra (`accept`, con el tamaño mínimo de los ajustes) y qué enlaces de sus posts
  nombran a otro (`links`). Recolección le da su sección sola.

Para que el Archivo sepa de dónde vino lo traído, el `store` de un endpoint devuelve
`source: { kind: 'trend' | 'search' | …, key }`. Usa las mismas rutas que las demás redes cuando
existan: `/users/:username` (y `/users/:username/<pestaña>`), `/posts/:id`, `/search?q=`,
`/search/users?q=`, `/trending`. Para algo que no es JSON (un fichero),
`endpoint({ ..., handle: (values, context) => Response })`.

## 3. La web (`apps/web/src/networks/mastodon`)

| Fichero            | Qué contiene                                                                                                                                                                                                                                                                                                                                 |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.ts`           | `mastodonApi`: las rutas de sus endpoints (`user: (name) => \`/api/mastodon/users/${enc(name)}\``)                                                                                                                                                                                                                                           |
| `links.ts`         | Qué página de la app abre un enlace suyo (`resolveMastodonLink`) o lo que se escribe en su buscador (`resolveMastodonInput`), y `MASTODON_LINKS` (adónde van las @menciones y #tags de sus textos)                                                                                                                                           |
| `searchAdapter.ts` | Sugerencias de su buscador (`SearchAdapter`, ver `lib/search.ts`)                                                                                                                                                                                                                                                                            |
| `feed.ts`          | `mastodonEntry(post)`: un post suyo como `FeedEntry` (el formato común de «Siguiendo», búsqueda y tendencias), y `mastodonFeed`: lo último de algo seguido, como `FeedPage` (`{ entries, extra?, next? }`: `next` pide la página siguiente, más antigua, y «Siguiendo» la usa al bajar; `extra`, lo que no va en orden, como un post fijado) |
| `pages.ts`         | `mastodonProfile` y `mastodonPost`: qué enseñan su perfil y sus posts (las páginas son las comunes de su tipo, ver abajo)                                                                                                                                                                                                                    |
| `styles.css`       | Las clases que solo usan sus páginas (opcional)                                                                                                                                                                                                                                                                                              |
| `index.tsx`        | **Su definición**: lo único que lee el resto de la app                                                                                                                                                                                                                                                                                       |

La definición (`index.tsx`) es lo único que lee el resto de la app; el tipo completo, con
cada campo explicado, está en `src/networks/types.ts`. Lo generado rellena los obligatorios.

### Perfil y post: las páginas de su tipo

Una red no escribe sus páginas de perfil (`/mastodon/@nombre`) ni de post: son las comunes
(`pages/NetworkProfile.tsx` y `pages/NetworkPost.tsx`), con la forma de su `type`, y la red
solo dice qué enseñan (`pages.ts`, con `defineProfile` y `definePost`):

- **Perfil** (`profile`): `path` (su endpoint por el @nombre), `view` (lo que responde, como
  `ProfileView`: nombre, foto, bio, cifras, enlaces, datos sueltos, `closed` si no deja ver sus
  posts…) y `useTabs`, sus pestañas (un hook: pueden depender de la cuenta, como en X). Cada
  pestaña es una lista de posts por páginas (`load`, una `FeedSource` que da `FeedPage` con su
  `next`) o una vista propia (`View`, p. ej. las listas de TikTok). Una pestaña puede llevar
  `note` (lo que la red no enseña), `unavailable` (por qué no se ve), `search` (buscar dentro,
  como en un canal de Telegram, con `?q=`) y `kept` (debajo, lo que el Archivo guardó del perfil
  mientras se sigue, para redes que solo dan los últimos posts). Huecos para lo propio: `Avatar`
  (las historias de TikTok), `Extra` (al final de la cabecera: destacadas, intereses) y `Below`
  (entre la cabecera y las pestañas: cuentas similares).
- **Post** (`post`): `route` (`'post/:id'`), `path` (su endpoint por los parámetros, o `null`
  si no valen), `view` (el post como `FeedEntry` y `details`: lugar, audio, temas, personas,
  subtítulos, su página en la red; en `text`, `parents`, los posts que responde), `useReplies`
  (sus respuestas como posts o sus comentarios, con orden a elegir; por defecto, el
  `loadComments` de su `FeedEntry`), `loadParents` (si la conversación viene aparte), `more`
  (secciones debajo: más de la cuenta, relacionados) y `Extra` (debajo del post: el artículo de X).

Conversaciones: `replyTo` (lo que responde un post, con su `id`) se carga al verse y la app
sube por la cadena hasta el post que la empezó; si la red da la conversación entera de una vez,
`load` puede devolverla como lista (X, Threads). Las respuestas de una respuesta van en su
`thread`, en un solo nivel y cada una con su `replyTo` (en la página de un post, la app las
agrupa sola por `replyTo.id`). En los comentarios, `loadReplies` abre las respuestas de uno, y
`replyTo` dice a quién contesta cada una.

Subtítulos de los vídeos: el `subtitles` de un `GalleryItem` (se pide al reproducirlo) devuelve
sus pistas, cada una con un WebVTT servido por la API de la red (los CDN no suelen dejar leerlos
desde otra web); el reproductor enseña entonces su botón de subtítulos.

Todo lo que una red sabe de un post va en su `FeedEntry` (encuesta, reacciones, adjuntos,
botones, reenviado, fijado, duración, continuación del hilo…), así que sale igual en su página,
en «Siguiendo», en la búsqueda y en el Archivo.

Campos opcionales, según lo que la red permita:

- `sections`: pestañas propias tras su inicio (p. ej. `{ to: '/mastodon/trending', label: 'Tendencias' }`; su página va en `routes`).
- `trends(periodo)`: un `source(...)` con lo que fue tendencia hoy, esta semana o este mes (`day`, `week`, `month`): aparece mezclado en «Tendencias» del inicio. Si su API solo dice «ahora», puede sacarlo del Archivo, como TikTok (`networks/tiktok/trends.ts`: lo más visto que se guardó de ese periodo).
- `trendFilters` (opcional): sus filtros en el diálogo «Filtrar» de «Tendencias»: `useGroups(elegidos)` (sus opciones pueden depender de lo elegido, como los temas de un país)
  (un hook con los grupos de opciones, p. ej. categorías o los temas del momento si hay cuenta),
  `sources(elegidos, periodo)` con lo que enseñar en lugar de `trends`, y `unfiltered`, qué sale sin
  elegir nada. Cada grupo es una pestaña del diálogo (`multiple`: casillas; si no, una opción,
  con `none` como «nada elegido»; `pills`: sus elegidos también junto a «Filtrar»). Van en la URL como `?<red>_<grupo>=valor`.
- `live`: `{ Rooms, path }`, un componente con los directos en emisión: aparece en «Directos» del inicio.
- `homeFeed` (opcional): un componente con lo que la red da para descubrir, a pantalla (TikTok: sus vídeos uno tras otro, un vídeo por cada gesto de scroll). Sale en su inicio, debajo de lo que se sigue (con `hint`: la invitación a bajar).
- `useExplore` (opcional): un hook que devuelve la `Source<FeedEntry[]>` (con `next` si pagina) de lo que la red da para descubrir, como lista de posts; la pestaña «Explorar» del inicio mezcla las de todas las redes, como «Siguiendo» (X: el «Para ti» de la cuenta; TikTok: los vídeos de su explore). Devuelve `null` mientras no se sepa (por ejemplo, si hay cuenta) y `{ unavailable }` si no se puede.
- `account`: `{ unlocks: '…', login: 'https://…' }` para su tarjeta en «Perfil» → «Cuentas»: qué añade conectarla y su página oficial de inicio de sesión, a la que lleva su nombre (necesita además su red en `packages/accounts/src/networks.ts`: sus cookies de sesión y cómo comprobarla).
- `find.accountGroup`: redes que comparten cuentas (Threads e Instagram usan `'meta'`).

`find.profiles`/`find.posts` reciben `{ account, kind }`. `account` dice si hay cuenta
conectada (`null` mientras se sabe). `kind` es la pestaña de la búsqueda general: `top`,
`latest` o `media`. Si la red no tiene búsqueda propia para una, da lo que tenga: la página
ordena por fecha en Recientes y se queda con lo que tiene fotos o vídeos en Multimedia. Devuelven un `source(...)`, `{ unavailable: 'por qué no' }` o `null` (esperar).

## 4. Lo que aparece solo

Con eso, sin tocar nada más:

- Entrada en el menú lateral y pestañas en la barra superior (su logo y `sections`).
- `/mastodon`: su inicio (buscador grande, atajos `examples`) y, cuando se sigue algo, «Siguiendo».
- Filtro «Mastodon» en «Perfil» (`/perfil?tab=following&red=mastodon`): lo seguido y el historial de esa red.
- Buscador de la barra superior dentro de la red, y sus sugerencias en el buscador general.
- Búsqueda general (`/search?q=`): su filtro y su parte en «Todas»; y su propia búsqueda, `/<red>/search?q=` (la misma página, solo con ella), adonde lleva su buscador. Un `source` con `next` sigue página a página al bajar.
- «Tendencias» y «Directos» del inicio, si define `trends` o `live`.
- Tarjeta en «Redes» del inicio, tarjeta en las cuentas de «Perfil» (si define `account`).
- Sus endpoints en el explorador de la API (`/explorer`), leídos de `GET /api/mastodon`.
- Los enlaces, @menciones y #tags de sus posts en cualquier lista mezclada.

- Su parte en Estadísticas, en el Archivo y en Recolección (seguidos, temas si tiene `search`, su índice si tiene `index`).

## 5. Comprobar

```sh
bun run typecheck
bun test                          # incluye el registro: falla si falta algo (icono, compose, web…)
(cd apps/web && bun run lint)
bun run format:check
bun run build
bun run nats:setup                # su credencial del bus
docker compose kill -s HUP nats   # NATS conoce la credencial nueva sin reiniciar
docker compose up -d --build      # y abrir http://localhost:3010/mastodon
```

`packages/networks/src/registry.test.ts` comprueba que cada red está en todos los sitios: su
paquete y servicio, su carpeta y definición en la web, su icono, fuera de «Próximamente», su
servicio en `docker-compose.yml` (con su propia credencial del bus) y, si tiene cuenta, que su servicio la gestiona y la extensión
puede leer sus cookies.
