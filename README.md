# Social APIs

APIs no oficiales de redes sociales y un frontend para explorar sus datos.

<small>Para fines educativos.</small>

Documentación: [arquitectura](docs/ARCHITECTURE.md) · [frontend](docs/FRONTEND.md) ·
[añadir una red](docs/ADDING_A_NETWORK.md) · [propuesta de mensajería](docs/PROPUESTA_MENSAJERIA.md) ·
[propuesta de búsqueda en Telegram](docs/PROPUESTA_BUSQUEDA_TELEGRAM.md) ·
[propuesta de base de datos](docs/PROPUESTA_BASE_DE_DATOS.md) ·
README de cada paquete (endpoints y límites).

## Estructura

```
apps/
  api/        Servidor Hono (Bun). Monta cada red bajo /api/<red> y, en producción, sirve el frontend.
  web/        Frontend Vite + React. Cada red en src/networks/<red>, el resto se construye a partir de ellas.
packages/
  browser/    Cuentas: login asistido en Chrome, sesiones cifradas y Chrome sin ventana.
  core/       Tipos y utilidades comunes (catálogo de endpoints, códigos de posts).
  instagram/  Cliente de Instagram: lectura de páginas, mapeos, tipos y sus rutas Hono.
  x/          Cliente de X (Twitter): token de invitado, GraphQL, mapeos, tipos y sus rutas Hono.
  threads/    Cliente de Threads: consultas, mapeos, tipos y sus rutas Hono.
  tiktok/     Cliente de TikTok: páginas, JSON sin firmar, Chrome sin pantalla para lo firmado y sus rutas Hono.
  telegram/   Cliente de Telegram: páginas públicas de t.me (fichas, canales, mensajes y comentarios).
docs/         Arquitectura, frontend y cómo añadir una red.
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
| `bun test` | Tests de los paquetes |
| `cd apps/web && bun run lint` | Lint de la web (oxlint) |
| `bun run build` | Compila la web en `apps/web/dist` |
| `bun run start` | Arranca la API, que sirve también la web compilada |

Variables de entorno de la API: `PORT` (3001 por defecto), `DEBUG=1` para ver las consultas a cada red y `WEB_DIST` para cambiar la carpeta de la web compilada.

## Producción

```sh
docker build -t social-apis .
docker run -d --name social-apis --restart unless-stopped -p 3010:3000 -v social-apis-data:/data social-apis
```

La imagen lleva Chromium para las cuentas: sin pantalla, el login se muestra dentro de la
web (ver [`packages/browser`](packages/browser/README.md)). El volumen `/data` guarda las
cuentas y sus sesiones; la app corre como el usuario `bun`
(si el volumen viene de una versión anterior, que era root:
`docker run --rm -u root -v social-apis-data:/data --entrypoint chown social-apis -R bun:bun /data`).

### TikTok a través del host

TikTok responde con captchas al Chromium del contenedor, y no al Chrome del ordenador. Por eso lo
que en TikTok necesita navegador (vídeos de perfiles, comentarios, relacionados y búsqueda) se
puede pedir a otra instancia de la app que corre en el host:

1. Instancia del host como servicio de usuario (`~/.config/systemd/user/social-apis.service`):

   ```ini
   [Service]
   WorkingDirectory=%h/Documentos/Repositorios/social-apis
   Environment=PORT=3001
   Environment=PATH=%h/.local/bin:/usr/local/bin:/usr/bin:/bin
   ExecStart=%h/.local/bin/npx -y bun run start
   Restart=on-failure

   [Install]
   WantedBy=default.target
   ```

   `systemctl --user enable --now social-apis`. Arranca al iniciar sesión en el escritorio.

2. El contenedor con la URL del host:

   ```sh
   docker run -d --name social-apis --restart unless-stopped -p 3010:3000 -v social-apis-data:/data \
     --add-host=host.docker.internal:host-gateway \
     -e TIKTOK_DELEGATE_URL=http://host.docker.internal:3001 \
     social-apis
   ```

Así, la cuenta de TikTok (para buscar) se conecta en «Cuentas» de la instancia del host (3001).

## Redes

| Red | Paquete | Rutas | Estado |
|---|---|---|---|
| Threads | [`packages/threads`](packages/threads/README.md) | `/api/threads/...` | Disponible |
| Instagram | [`packages/instagram`](packages/instagram/README.md) | `/api/instagram/...` | Disponible |
| X / Twitter | [`packages/x`](packages/x/README.md) | `/api/x/...` | Disponible (sin sesión: perfiles, posts, artículos, comunidades, tendencias, directos, Spaces y deportes) |
| TikTok | [`packages/tiktok`](packages/tiktok/README.md) | `/api/tiktok/...` | Disponible (sin sesión: perfiles, vídeos, comentarios, explorar y directos; búsqueda con cuenta) |
| Telegram | [`packages/telegram`](packages/telegram/README.md) | `/api/telegram/...` | Disponible (sin cuenta: canales públicos con mensajes, búsqueda y comentarios; fichas de grupos, personas y bots) |

### Añadir una red

Un paquete `packages/<red>` (cliente y rutas) y una carpeta `apps/web/src/networks/<red>`
(páginas y su definición), registrada en `apps/web/src/networks/index.ts`. Menú, rutas,
buscadores, búsqueda general, «Para ti», tendencias, directos, cuentas y explorador salen
solos de la definición. Paso a paso en [docs/ADDING_A_NETWORK.md](docs/ADDING_A_NETWORK.md).

## Acceso y cuentas

- **Sin login.** La aplicación no pide contraseña: cualquiera que llegue al puerto del servidor
  puede usarla, también las cuentas conectadas (para buscar con ellas). Ábrela solo en
  `localhost` o en una red de confianza; no la publiques en Internet. Solo se rechazan las
  peticiones que cambian algo (conectar o quitar cuentas) si vienen de otra web.
- **Cuentas de las redes** (página «Cuentas»): login asistido en una ventana de Chrome del
  servidor, con la sesión cifrada por el llavero del sistema. Ver
  [`packages/browser`](packages/browser/README.md).
- `DATA_DIR` (por defecto `~/.local/share/social-apis`) guarda las cuentas y los perfiles de
  Chrome. No lo copies ni lo subas a ningún sitio.
