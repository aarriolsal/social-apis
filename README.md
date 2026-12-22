# Social APIs

APIs no oficiales de redes sociales y un frontend para explorar sus datos.

<small>Para fines educativos.</small>

## Estructura

```
apps/
  api/        Servidor Hono (Bun). Monta cada red bajo /api/<red> y, en producción, sirve el frontend.
  web/        Frontend Vite + React.
packages/
  browser/    Cuentas: login asistido en Chrome, sesiones cifradas y Chrome sin ventana.
  core/       Tipos y utilidades comunes (catálogo de endpoints, códigos de posts).
  instagram/  Cliente de Instagram: lectura de páginas, mapeos, tipos y sus rutas Hono.
  x/          Cliente de X (Twitter): token de invitado, GraphQL, mapeos, tipos y sus rutas Hono.
  threads/    Cliente de Threads: consultas, mapeos, tipos y sus rutas Hono.
  tiktok/     Cliente de TikTok: páginas, JSON sin firmar, Chrome sin pantalla para lo firmado y sus rutas Hono.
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
docker run -d --name social-apis --restart unless-stopped -p 3010:3000 -v social-apis-data:/data social-apis
```

La imagen lleva Chromium para las cuentas: sin pantalla, el login se muestra dentro de la
web (ver [`packages/browser`](packages/browser/README.md)). El volumen `/data` guarda la
contraseña de la app, las cuentas y sus sesiones; la app corre como el usuario `bun`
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
   Environment=DELEGATE_TOKEN_FILE=%h/.local/share/social-apis/delegate-token
   ExecStart=%h/.local/bin/npx -y bun run start
   Restart=on-failure

   [Install]
   WantedBy=default.target
   ```

   `systemctl --user enable --now social-apis`. Arranca al iniciar sesión en el escritorio.

2. Un token largo y aleatorio en `~/.local/share/social-apis/delegate-token` (permisos `600`).
   La instancia del host solo lo acepta para `GET /api/tiktok/*`.

3. El contenedor con la URL del host y el token montado como fichero:

   ```sh
   docker run -d --name social-apis --restart unless-stopped -p 3010:3000 -v social-apis-data:/data \
     --add-host=host.docker.internal:host-gateway \
     -e TIKTOK_DELEGATE_URL=http://host.docker.internal:3001 \
     -e TIKTOK_DELEGATE_TOKEN_FILE=/run/secrets/tiktok-delegate-token \
     -v $HOME/.local/share/social-apis/delegate-token:/run/secrets/tiktok-delegate-token:ro \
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

### Añadir una red

1. Crea `packages/<red>` siguiendo los de Threads o Instagram: el cliente, sus mapeos, un `api-types.ts` con los tipos de las respuestas, un router Hono que se exporta desde `src/index.ts` y su catálogo en `src/endpoints.ts` (servido en `GET /api/<red>` para el explorador; los tipos están en `@social-apis/core`). Añade su `package.json` al `Dockerfile`.
2. Móntalo en `apps/api/src/index.ts` con `app.route('/api/<red>', ...)` y añade su clase de error al `onError`.
3. En la web, activa la red en `apps/web/src/networks.ts` con su `apiBase`, su color y marca, una línea de lo que ofrece (`tagline`), sus secciones (`links`, que salen en el menú lateral y en su cabecera), su adaptador de búsqueda (`search`) y su sección para la búsqueda global (`SearchSection`). Añade sus páginas en `apps/web/src/pages/<red>/` y sus rutas en `App.tsx`, dentro de `<NetworkLayout id="<red>" />`. Con eso aparece sola en el inicio, en el buscador general y en el explorador de la API (`/explorer`), que lee su catálogo.

## Acceso y cuentas

- **La aplicación pide contraseña.** La primera vez, la web pide elegirla junto con un
  **código de configuración** que el servidor escribe en su log al arrancar (`setup code`),
  para que nadie más en la red pueda fijarla antes. Se guarda como hash argon2id en
  `DATA_DIR/auth.json`. Las sesiones son cookies firmadas `HttpOnly` y `SameSite=Strict` de
  30 días; cambiar la contraseña cierra todas las demás. Tras 5 intentos fallidos se bloquea
  15 minutos.
- **Cuentas de las redes** (página «Cuentas»): login asistido en una ventana de Chrome del
  servidor, con la sesión cifrada por el llavero del sistema. Ver
  [`packages/browser`](packages/browser/README.md).
- `DATA_DIR` (por defecto `~/.local/share/social-apis`) guarda la contraseña, las cuentas y
  los perfiles de Chrome. No lo copies ni lo subas a ningún sitio.
- Detrás de un proxy inverso, `TRUST_PROXY=1` hace que el bloqueo por intentos use
  `x-forwarded-for`.
