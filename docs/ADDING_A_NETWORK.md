# Añadir una red social

Una red son dos piezas: un **paquete** con su cliente y sus rutas (`packages/<red>`) y una
**carpeta en la web** con sus páginas y su definición (`apps/web/src/networks/<red>`). El
resto de la aplicación (menú, rutas, inicio, «Siguiendo», buscadores, búsqueda general,
tendencias, directos, cuentas, explorador de la API) se construye sola a partir de esas dos
piezas.

En los ejemplos la red se llama `mastodon`; cámbialo por el id de la tuya (minúsculas, sin
espacios: es parte de las URL `/mastodon/...` y `/api/mastodon/...`).

## 1. El paquete (`packages/mastodon`)

Los cuatro paquetes tienen la misma forma (`packages/threads` es el más sencillo):

| Fichero            | Qué contiene                                                                                                                                                                                                                                                                                        |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json`     | `"name": "@social-apis/mastodon"`, `exports` de `.` (`src/index.ts`) y `./api-types`, dependencia de `@social-apis/core`, scripts `typecheck` y `test`                                                                                                                                              |
| `src/consts.ts`    | URL, user agent, tiempos (`REQUEST_TIMEOUT_MS`, `RESPONSE_TTL_MS`…)                                                                                                                                                                                                                                 |
| `src/client.ts`    | Cómo se habla con la red: su error (`MastodonApiError`), token o sesión (`renewable`), caché (`createCache`) y la función de petición                                                                                                                                                               |
| `src/fetch.ts`     | Una función por recurso (`fetchUser`, `fetchPost`…): los datos **crudos** de la red, o `null` si no existe                                                                                                                                                                                          |
| `src/types.ts`     | Tipos de lo que responde la red                                                                                                                                                                                                                                                                     |
| `src/map.ts`       | `mapUser`, `mapPost`…: de lo crudo a la forma de la API                                                                                                                                                                                                                                             |
| `src/api-types.ts` | `export type MastodonUser = ReturnType<typeof mapUser>`…: los tipos que usa la web                                                                                                                                                                                                                  |
| `src/api.ts`       | **Sus endpoints**, declarados con `defineApi`: de ahí salen las rutas y el catálogo                                                                                                                                                                                                                 |
| `src/store.ts`     | `mastodonPost(post)` y `mastodonProfile(profile)`: sus publicaciones y perfiles en el formato común (`PostRecord`, `ProfileRecord` de `core/server`). Cada endpoint que devuelve contenido lo dice con `store: (answer) => ({ posts: answer.posts.map(mastodonPost) })`, y entra solo en el Archivo |
| `src/index.ts`     | Exporta `mastodonApi`, `MastodonApiError` y lo que usen otros paquetes                                                                                                                                                                                                                              |
| `src/server.ts`    | Su servicio independiente: `startRecorder()` (de `@social-apis/db`, para guardar lo que pasa) y `export default serveNetwork({ api: mastodonApi, port: 3106 })` (con `accounts: accountRoutesFor(['mastodon'])` si tiene cuenta). Y en `package.json`, `"start": "bun run src/server.ts"`           |
| `src/*.test.ts`    | Tests con `bun test`, sin red (mapeos, lectura de enlaces, validación de parámetros)                                                                                                                                                                                                                |
| `README.md`        | Sus endpoints, límites y de dónde sale cada dato                                                                                                                                                                                                                                                    |

Las piezas comunes están en `@social-apis/core/server`:

- `defineApi({ id, endpoints })` y `endpoint({...})`: cada endpoint dice su ruta, grupo y
  resumen (para el explorador), sus parámetros (`param.path`, `param.query`, `param.optional`,
  `param.oneOf`, `param.int`: se validan antes de llamar a la red), cómo cargar (`load`) y cómo
  mapear (`map`). Con eso ya tiene `?raw=1` (lo cargado, sin mapear), 404 si `load` o `map`
  devuelven `null` o si un parámetro de ruta no puede existir, 400 si una opción no es válida,
  y su entrada en el catálogo de `GET /api/mastodon`.
- `NetworkError`: el error de la red con `code` (`upstream`, `rate_limited`, `login_required`,
  `captcha`). El servidor lo traduce igual para todas (502, o 503 si limita).
- `createCache({ ttlMs, size })` (respuestas, compartiendo las peticiones en curso) y
  `renewable(create, ttlMs)` (un token o sesión que caduca y se renueva si la red lo rechaza).

`src/client.ts`:

```ts
import { createCache, NetworkError, type NetworkErrorCode } from '@social-apis/core/server'
import { BASE_URL, REQUEST_TIMEOUT_MS, RESPONSE_TTL_MS, USER_AGENT } from './consts'

export class MastodonApiError extends NetworkError {
  constructor(message: string, code: NetworkErrorCode = 'upstream') {
    super('Mastodon', message, code)
  }
}

const cache = createCache({ ttlMs: RESPONSE_TTL_MS })

// GET of its JSON API; null for a 404.
export const getJson = <T>(path: string) =>
  cache.get(path, async (): Promise<T | null> => {
    const response = await fetch(`${BASE_URL}${path}`, {
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (response.status === 404) return null
    if (response.status === 429) throw new MastodonApiError('Mastodon is limiting this server', 'rate_limited')
    if (!response.ok) throw new MastodonApiError(`${path}: HTTP ${response.status}`)
    return (await response.json()) as T
  })
```

`src/api.ts`:

```ts
import { defineApi, endpoint, param } from '@social-apis/core/server'
import { fetchUser, fetchUserPosts, searchAccounts } from './fetch'
import { mapSearch, mapUser, mapUserPosts } from './map'

const username = param.path('Nombre de usuario, sin @', 'Gargron', { pattern: /^\w{1,30}$/ })

export const mastodonApi = defineApi({
  id: 'mastodon',
  endpoints: [
    endpoint({
      path: '/users/:username',
      group: 'Perfiles',
      summary: 'Perfil: bio, seguidores, nº de posts',
      params: { username },
      load: fetchUser,
      map: mapUser,
      notFound: 'User not found',
    }),
    endpoint({
      path: '/users/:username/posts',
      group: 'Perfiles',
      summary: 'Sus últimos posts',
      params: { username, limit: param.int(1, 40, 20, 'Cuántos') },
      load: fetchUserPosts,
      map: (data, { username }) => mapUserPosts({ username, data }),
      notFound: 'User not found',
    }),
    endpoint({
      path: '/search/users',
      group: 'Búsqueda',
      summary: 'Perfiles por nombre',
      params: { q: param.query('Texto a buscar', 'gargron') },
      load: ({ q }) => searchAccounts({ query: q }),
      map: (data, { q }) => mapSearch({ query: q, data }),
    }),
  ],
})
```

Para que los trabajos en segundo plano mantengan al día lo que se sigue de la red, `defineApi`
recibe `refresh`: por cada tipo de cosa seguible, las rutas que hay que pedir
(`refresh: { profile: (key) => [`/users/${key}`, `/users/${key}/posts`] }`). Si sus listas se
pueden leer hacia atrás para un índice, también `backfill` (ver la de Telegram). Lo que se
puede recoger con horario en **Recolección** sin ser algo seguido (tendencias, una búsqueda) va
en `collect`: su etiqueta, sus parámetros (con opciones o texto), las rutas para unos valores y
un nombre corto (ver X o TikTok). Solo lo que se lee sin cuenta: nada se
ejecuta solo en él. La excepción es `search` (un parámetro, `q`): es lo que usan los **temas**
de Recolección (la misma búsqueda en cada red que la tenga). Si la red solo busca con cuenta,
va con `account: true`, y un tema la usa solo si el usuario la elige a mano. Si una publicación guardada se puede pedir sola, `postPath` da su ruta a partir de su id y su
enlace (`/posts/:id`, con 404 cuando ya no existe): así el trabajador nota las que borra un
perfil seguido. Para que el Archivo sepa de dónde vino lo traído, su `store` devuelve
`source: { kind: 'trend' | 'search' | …, key }`.

Usa las mismas rutas que las demás redes cuando existan: `/users/:username` (y
`/users/:username/<pestaña>`), `/posts/:id`, `/search?q=`, `/search/users?q=`, `/trending`.
Para algo que no es JSON (un fichero), `endpoint({ ..., handle: (values, context) => Response })`.

Luego:

1. **Pasarela** (`apps/api/src/index.ts`): añade `mastodonApi` a `NETWORK_APIS` (y
   `"@social-apis/mastodon": "workspace:*"` a `apps/api/package.json`). Rutas y errores ya
   quedan resueltos, dentro de la pasarela o reenviados a su servicio.
2. **Servicio:** añádelo a `scripts/services.ts` (con su puerto) y a `docker-compose.yml` (un
   servicio `mastodon` con `command: ['bun', 'run', 'packages/mastodon/src/server.ts']`, y
   `MASTODON_SERVICE_URL: http://mastodon:3000` en la pasarela).
3. **Docker** (`Dockerfile`): copia su `package.json` junto a los demás en la fase de build.
4. **Web**: añade `"@social-apis/mastodon": "workspace:*"` a `devDependencies` de
   `apps/web/package.json` y ejecuta `bun install`.

## 2. La carpeta de la web (`apps/web/src/networks/mastodon`)

| Fichero                    | Qué contiene                                                                                                                                                                                                                                                                                                                                 |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.ts`                   | `mastodonApi`: las rutas de sus endpoints (`user: (name) => \`/api/mastodon/users/${enc(name)}\``)                                                                                                                                                                                                                                           |
| `links.ts`                 | Qué página de la app abre un enlace suyo (`resolveMastodonLink`) o lo que se escribe en su buscador (`resolveMastodonInput`), y `MASTODON_LINKS` (adónde van las @menciones y #tags de sus textos)                                                                                                                                           |
| `searchAdapter.ts`         | Sugerencias de su buscador (`SearchAdapter`, ver `lib/search.ts`)                                                                                                                                                                                                                                                                            |
| `feed.ts`                  | `mastodonEntry(post)`: un post suyo como `FeedEntry` (el formato común de «Siguiendo», búsqueda y tendencias), y `mastodonFeed`: lo último de algo seguido, como `FeedPage` (`{ entries, extra?, next? }`: `next` pide la página siguiente, más antigua, y «Siguiendo» la usa al bajar; `extra`, lo que no va en orden, como un post fijado) |
| `Profile.tsx`, `Post.tsx`… | Sus páginas. Para seguir algo usan `FollowButton` y `useRecordVisit` (historial)                                                                                                                                                                                                                                                             |
| `styles.css`               | Las clases que solo usan sus páginas (opcional)                                                                                                                                                                                                                                                                                              |
| `index.tsx`                | **Su definición**: lo único que lee el resto de la app                                                                                                                                                                                                                                                                                       |

### La definición (`index.tsx`)

El tipo completo, con cada campo explicado, está en `src/networks/types.ts`. Mínimo:

```tsx
import type { MastodonPost, MastodonSearch } from '@social-apis/mastodon/api-types'
import { source } from '../../lib/sources'
import type { NetworkDefinition } from '../types'
import { mastodonApi } from './api'
import { mastodonEntry, mastodonFeed } from './feed'
import { MASTODON_LINKS } from './links'
import { MastodonPostPage } from './Post'
import { MastodonProfilePage } from './Profile'
import { mastodonSearch } from './searchAdapter'
import './styles.css'

export const mastodon: NetworkDefinition = {
  id: 'mastodon',
  name: 'Mastodon',
  color: '#6364ff',
  tagline: 'Perfiles y posts de cualquier instancia, sin sesión.',
  routes: [
    { path: 'post/:id', element: <MastodonPostPage /> },
    // El perfil, el último: /mastodon/@usuario
    { path: ':handle', element: <MastodonProfilePage /> },
  ],
  examples: [{ to: '/mastodon/@Gargron', label: '@Gargron' }],
  search: mastodonSearch,
  textLinks: MASTODON_LINKS,
  feed: mastodonFeed,
  find: {
    profiles: (query) =>
      source(mastodonApi.searchUsers(query), (data: MastodonSearch) =>
        data.accounts.map((account) => ({
          username: account.username,
          name: account.display_name,
          bio: account.note,
          verified: false,
          avatar: account.avatar_url,
        })),
      ),
    posts: (query) =>
      source(mastodonApi.search(query), (data: MastodonSearch) => data.posts.map((post: MastodonPost) => mastodonEntry(post))),
    postsLabel: 'Posts',
  },
}
```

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

### Registrarla

En `apps/web/src/networks/index.ts`:

```ts
import { mastodon } from './mastodon'

const DEFINITIONS: NetworkDefinition[] = [threads, instagram, x, tiktok, mastodon]
```

Y su icono en `apps/web/public/networks/mastodon.png` (128×128, sacado de la propia web de la
red). Si estaba en la lista de «Próximamente» (`apps/web/src/networks/upcoming.ts`), quítala de
ahí: el icono ya está.

## 3. Lo que aparece solo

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

## 4. Comprobar

```sh
bun run typecheck                 # la definición cumple el contrato
bun run format                    # mismo estilo que el resto (Prettier)
(cd apps/web && bun run lint)
bun test
bun run build && bun run start    # y abrir http://localhost:3001
```
