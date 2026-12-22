# Arquitectura

Social APIs lee datos públicos de Threads, Instagram, X y TikTok sin las APIs oficiales y los
enseña en una web. Es un monorepo de [Bun](https://bun.sh) con workspaces:

```
apps/
  api/            Servidor Hono: monta cada red bajo /api/<red>, las cuentas y, en producción, la web
  web/            Frontend React (Vite)               → docs/FRONTEND.md
packages/
  core/           Tipos comunes: catálogo de endpoints (ApiCatalog), códigos de posts de Instagram/Threads
  browser/        Cuentas: Chrome con perfil propio por red, login asistido, Chrome sin ventana (CDP)
  threads/        Cliente de Threads   ┐
  instagram/      Cliente de Instagram │ cada uno: cliente, tipos crudos, mapeos,
  x/              Cliente de X         │ api-types, rutas Hono y catálogo
  tiktok/         Cliente de TikTok    ┘
docs/             Esta documentación
```

## Flujo de una petición

```
navegador ──GET /api/x/users/NASA──▶ apps/api (Hono)
                                        │  middleware: rechaza POST/DELETE de otras webs
                                        ▼
                                   packages/x/routes.ts ──▶ fetch.ts ──▶ api.x.com (token de invitado)
                                        │                              ▲
                                        │◀── types.ts (crudo) ─────────┘
                                        ▼
                                   map.ts → JSON con la forma de api-types.ts
                                        (o la respuesta cruda con ?raw=1)
```

- **Sin login.** La app no tiene usuarios ni contraseña: quien llega al servidor puede usarla.
  Por eso no debe exponerse a Internet ni a redes en las que no se confía. Lo único que se
  comprueba es que las peticiones que cambian algo (conectar o quitar cuentas) vengan de la
  propia web (cabecera `Origin`), para que otra página abierta en el navegador no pueda
  hacerlas.
- **Errores.** Cada paquete lanza su error (`XApiError`…) y `apps/api/src/index.ts` los traduce:
  `502` si la red responde con un error, `503` si limita (con `retry_after` en los captchas de
  TikTok), `504` si no responde, `412` si hace falta una cuenta (`account_required`,
  `session_expired`), `409` si la cuenta está ocupada. El cuerpo siempre es
  `{ error, message? }`.
- **Caché.** Cada cliente guarda las respuestas unos minutos en memoria; la web guarda las de
  la sesión del navegador (`apps/web/src/lib/api.ts`) y comparte las peticiones repetidas.
- **Catálogo.** `GET /api/<red>` devuelve su `ApiCatalog` (`packages/<red>/src/endpoints.ts`):
  rutas, parámetros con ejemplos y si aceptan `?raw=1`. El explorador de la web (`/explorer`) lo
  lee para documentarlas y probarlas.

## Cómo obtiene los datos cada red

| Red | Sin cuenta | Con cuenta (página «Cuentas») |
|---|---|---|
| Threads | GraphQL de la web con tokens públicos de la página | — |
| Instagram | Páginas públicas y su GraphQL; perfiles a través de la búsqueda de Threads | — |
| X | GraphQL con token de invitado (`api.x.com`), API REST 1.1 para directos | Búsqueda: se hace en su Chrome sin ventana, que firma las peticiones |
| TikTok | Páginas y JSON públicos; lo firmado, en Chrome sin ventana | Búsqueda |

Los detalles (endpoints, límites, de dónde sale cada campo) están en el README de cada paquete.

## Cuentas (`packages/browser`)

Una red puede necesitar una cuenta para algunas cosas (buscar en X o TikTok). La cuenta se
conecta en un Chrome con un perfil propio por red, en el que el usuario inicia sesión él
mismo: la app no ve ni guarda la contraseña de la red. Las cookies quedan cifradas en el perfil
de Chrome dentro de `DATA_DIR`. Sin pantalla (Docker), la página de login se transmite a la web
(`/api/accounts/:network/remote/*`). Ver `packages/browser/README.md`.

| Ruta | Qué hace |
|---|---|
| `GET /api/accounts` | Estado de cada cuenta (`ok`, `expired`…) |
| `POST /api/accounts/:network/connect` | Abre el login de la red |
| `GET /api/accounts/:network/remote/stream` · `POST …/remote/input` | Login dentro de la web |
| `POST /api/accounts/:network/check` · `POST …/cancel` · `DELETE /api/accounts/:network` | Comprobar, cancelar, desconectar |

## TikTok a través del host

En Docker, TikTok contesta con captchas al Chromium del contenedor. Con
`TIKTOK_DELEGATE_URL=http://host.docker.internal:3001`, lo que en TikTok necesita navegador se
pide a otra instancia de la app que corre en el host (`packages/tiktok/src/delegate.ts`), que
contesta con los datos crudos (`?raw=1`). La cuenta de TikTok se conecta en esa instancia.

## Datos en disco

`DATA_DIR` (por defecto `~/.local/share/social-apis`; `/data` en Docker): perfiles de Chrome
de las cuentas y sus metadatos, con permisos solo para el usuario de la app. Lo seguido y el
historial no van al servidor: los guarda el navegador (`localStorage`).

## Variables de entorno

| Variable | Para qué |
|---|---|
| `PORT` | Puerto del servidor (3001; 3000 en Docker) |
| `DATA_DIR` | Carpeta de datos |
| `WEB_DIST` | Web compilada que sirve el servidor (por defecto `apps/web/dist`) |
| `DEBUG=1` | Escribe en el log las consultas a cada red |
| `TIKTOK_DELEGATE_URL` | Instancia que hace lo de TikTok que necesita navegador |
| `CHROME_BIN`, `CHROME_FLAGS`, `CHROME_PASSWORD_STORE`, `ACCOUNTS_LOGIN` | Chrome de las cuentas (ver `packages/browser`) |
| `API_URL` | Solo en desarrollo: adónde reenvía Vite `/api` |
