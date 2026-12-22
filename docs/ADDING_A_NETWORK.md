# Añadir una red social

Una red son dos piezas: un **paquete** con su cliente y sus rutas (`packages/<red>`) y una
**carpeta en la web** con sus páginas y su definición (`apps/web/src/networks/<red>`). El
resto de la aplicación (menú, rutas, inicio, «Para ti», buscadores, búsqueda general,
tendencias, directos, cuentas, explorador de la API) se construye sola a partir de esas dos
piezas.

En los ejemplos la red se llama `mastodon`; cámbialo por el id de la tuya (minúsculas, sin
espacios: es parte de las URL `/mastodon/...` y `/api/mastodon/...`).

## 1. El paquete (`packages/mastodon`)

Copia la estructura de `packages/threads` (la más sencilla) o `packages/x`:

| Fichero | Qué contiene |
|---|---|
| `package.json` | `"name": "@social-apis/mastodon"`, `exports` de `.` (`src/index.ts`) y `./api-types` (`src/api-types.ts`), scripts `typecheck` y `test` |
| `src/client.ts` o `src/fetch.ts` | Las peticiones a la red. Lanza una clase de error propia (`MastodonApiError`) con `code` (`rate_limited`, `not_found`…) |
| `src/types.ts` | Los tipos de lo que responde la red (crudo) |
| `src/map.ts` | Funciones `mapProfile`, `mapPost`… que pasan lo crudo a la forma de la API |
| `src/api-types.ts` | `export type MastodonProfile = ReturnType<typeof mapProfile>` …: los tipos que usa la web |
| `src/routes.ts` | Un `Hono` con las rutas. Cada ruta acepta `?raw=1` para devolver la respuesta sin mapear |
| `src/endpoints.ts` | El catálogo (`ApiCatalog` de `@social-apis/core`) que sirve `GET /api/mastodon` y lee el explorador |
| `src/index.ts` | Exporta `mastodonRoutes`, `MastodonApiError` y lo que use el servidor |
| `src/*.test.ts` | Tests con `bun test` (mapeos y lectura de enlaces, sin red) |
| `README.md` | Sus endpoints, límites y de dónde sale cada dato |

Luego:

1. **Servidor** (`apps/api/src/index.ts`): `app.route('/api/mastodon', mastodonRoutes)` y un
   caso en `app.onError` que traduzca `MastodonApiError` (502 si la red falla, 503 si limita).
2. **Docker** (`Dockerfile`): copia su `package.json` junto a los demás en la fase de build.
3. **Web**: añade `"@social-apis/mastodon": "workspace:*"` a `devDependencies` de
   `apps/web/package.json` y ejecuta `bun install`.

## 2. La carpeta de la web (`apps/web/src/networks/mastodon`)

| Fichero | Qué contiene |
|---|---|
| `api.ts` | `mastodonApi`: las rutas de sus endpoints (`user: (name) => \`/api/mastodon/users/${enc(name)}\``) |
| `links.ts` | Qué página de la app abre un enlace suyo (`resolveMastodonLink`) o lo que se escribe en su buscador (`resolveMastodonInput`), y `MASTODON_LINKS` (adónde van las @menciones y #tags de sus textos) |
| `searchAdapter.ts` | Sugerencias de su buscador (`SearchAdapter`, ver `lib/search.ts`) |
| `feed.ts` | `mastodonEntry(post)`: un post suyo como `FeedEntry` (el formato común de «Para ti», búsqueda y tendencias), y `mastodonFeed`: lo último de algo seguido |
| `Profile.tsx`, `Post.tsx`… | Sus páginas. Para seguir algo usan `FollowButton` y `useRecordVisit` (historial) |
| `styles.css` | Las clases que solo usan sus páginas (opcional) |
| `index.tsx` | **Su definición**: lo único que lee el resto de la app |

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
    posts: (query) => source(mastodonApi.search(query), (data: MastodonSearch) => data.posts.map((post: MastodonPost) => mastodonEntry(post))),
    postsLabel: 'Posts',
  },
}
```

Campos opcionales, según lo que la red permita:

- `sections`: pestañas propias entre su inicio y «Perfil» (p. ej. `{ to: '/mastodon/trending', label: 'Tendencias' }`; su página va en `routes`).
- `trends`: un `source(...)` con lo que es tendencia: aparece mezclado en «Tendencias» del inicio.
- `live`: `{ Rooms, path }`, un componente con los directos en emisión: aparece en «Directos» del inicio.
- `account`: `{ unlocks: '…' }` si conectar una cuenta en «Cuentas» añade algo (necesita además su soporte en `packages/browser`).
- `find.more`: enlace a su propia página de búsqueda; `find.accountGroup`: redes que comparten cuentas (Threads e Instagram usan `'meta'`).
- `commentsNote`: aviso mientras cargan sus comentarios, si tardan.

`find.profiles`/`find.posts` reciben `{ account }` (si hay cuenta conectada, `null` mientras se
sabe) y devuelven un `source(...)`, `{ unavailable: 'por qué no' }` o `null` (esperar).

### Registrarla

En `apps/web/src/networks/index.ts`:

```ts
import { mastodon } from './mastodon'

const DEFINITIONS: NetworkDefinition[] = [threads, instagram, x, tiktok, mastodon]
```

Y su icono en `apps/web/public/networks/mastodon.png` (cuadrado, unos 64 px).

## 3. Lo que aparece solo

Con eso, sin tocar nada más:

- Entrada en el menú lateral y pestañas en la barra superior (su logo, `sections`, «Perfil»).
- `/mastodon`: su inicio (buscador grande, atajos `examples`) y, cuando se sigue algo, «Para ti».
- `/mastodon/perfil`: lo seguido y el historial de esa red.
- Buscador de la barra superior dentro de la red, y sus sugerencias en el buscador general.
- Búsqueda general (`/search?q=`): su pestaña con dos columnas y su parte en «Todas».
- «Tendencias» y «Directos» del inicio, si define `trends` o `live`.
- Tarjeta en «Redes» del inicio, tarjeta en «Cuentas» (si define `account`).
- Sus endpoints en el explorador de la API (`/explorer`), leídos de `GET /api/mastodon`.
- Los enlaces, @menciones y #tags de sus posts en cualquier lista mezclada.

## 4. Comprobar

```sh
bun run typecheck                 # la definición cumple el contrato
(cd apps/web && bun run lint)
bun test
bun run build && bun run start    # y abrir http://localhost:3001
```
