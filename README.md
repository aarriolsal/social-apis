# Social APIs

APIs no oficiales de redes sociales y un frontend para explorar sus datos.

<small>Para fines educativos.</small>

## Estructura

```
apps/
  api/        Servidor Hono (Bun). Monta cada red bajo /api/<red> y, en producción, sirve el frontend.
  web/        Frontend Vite + React.
packages/
  threads/    Cliente de Threads: consultas, mapeos, tipos y sus rutas Hono.
```

## Desarrollo

Necesita [Bun](https://bun.sh).

```sh
bun install
bun run dev        # API en http://localhost:3001 y web en http://localhost:5173
```

La web reenvía `/api` a la API (ver `apps/web/vite.config.ts`). Otros scripts:

| Script | Qué hace |
|---|---|
| `bun run dev:api` / `bun run dev:web` | Arranca solo una de las dos partes |
| `bun run typecheck` | Comprueba los tipos de todos los paquetes |
| `bun run build` | Compila la web en `apps/web/dist` |
| `bun run start` | Arranca la API, que sirve también la web compilada |

Variables de entorno de la API: `PORT` (3001 por defecto), `DEBUG=1` para ver las consultas a cada red y `WEB_DIST` para cambiar la carpeta de la web compilada.

## Producción

```sh
docker build -t social-apis .
docker run -p 3000:3000 social-apis
```

## Redes

| Red | Paquete | Rutas | Estado |
|---|---|---|---|
| Threads | [`packages/threads`](packages/threads/README.md) | `/api/threads/...` | Disponible |
| Instagram | — | `/api/instagram/...` | Pendiente |
| X / Twitter | — | `/api/twitter/...` | Pendiente |

### Añadir una red

1. Crea `packages/<red>` siguiendo el de Threads: el cliente, sus mapeos, un `api-types.ts` con los tipos de las respuestas y un router Hono que se exporta desde `src/index.ts`.
2. Móntalo en `apps/api/src/index.ts` con `app.route('/api/<red>', ...)` y añade su clase de error al `onError`.
3. En la web, activa la red en `apps/web/src/networks.ts` y añade sus páginas en `apps/web/src/pages/<red>/` y sus rutas en `App.tsx`.
