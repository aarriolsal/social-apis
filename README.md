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
  core/       Tipos y utilidades comunes (catálogo de endpoints, códigos de posts) y core/server (API, errores, servicios).
  db/         Base de datos PostgreSQL (Drizzle): usuarios, seguidos e historial, con sus migraciones.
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

| Script                                | Qué hace                                           |
| ------------------------------------- | -------------------------------------------------- |
| `bun run dev:api` / `bun run dev:web` | Arranca solo una de las dos partes                 |
| `bun run typecheck`                   | Comprueba los tipos de todos los paquetes          |
| `bun test`                            | Tests de los paquetes                              |
| `cd apps/web && bun run lint`         | Lint de la web (oxlint)                            |
| `bun run build`                       | Compila la web en `apps/web/dist`                  |
| `bun run start`                       | Arranca la API, que sirve también la web compilada |

Variables de entorno de la API: `PORT` (3001 por defecto), `DEBUG=1` para ver las consultas a cada red y `WEB_DIST` para cambiar la carpeta de la web compilada.

## Servicios

Cada red es un **servicio independiente** (`packages/<red>/src/server.ts`): su propio proceso y
puerto, con su API y su cuenta (y el Chrome de esa cuenta). Delante va una **pasarela**
(`apps/api`) que sirve la web y reenvía `/api/<red>` al servicio de cada red. Si un servicio cae,
sus rutas responden 503 y el resto sigue funcionando; `GET /api/health` dice cuál está caído.

| Cómo                             | Qué arranca                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `bun run start`                  | Todo en un proceso (la pasarela monta todas las redes dentro). Para desarrollo y la instancia del host |
| `bun run start:services`         | Un proceso por red (puertos 3101-3105) y la pasarela (`PORT`, 3001) apuntando a ellos                  |
| `bun run --cwd packages/x start` | Solo el servicio de X (o el de cualquier red), en su puerto                                            |
| `docker compose up -d --build`   | Producción: un contenedor por servicio y la pasarela en el 3010                                        |

La pasarela decide red a red: con `<RED>_SERVICE_URL` (p. ej. `X_SERVICE_URL=http://x:3000`)
reenvía a ese servicio; sin ella, monta la red en su propio proceso. Ver
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Base de datos

PostgreSQL 18 (servicio `db` de `docker-compose.yml`) guarda los **usuarios**, lo que cada uno
**sigue** (perfiles, hashtags, lugares, comunidades, búsquedas) y su **historial**, y además el
**contenido que pasa por la app** (perfiles, publicaciones, hashtags, menciones, enlaces y la
evolución de sus cifras), en el que se busca desde la página **Archivo** (`/archivo`). Las dos
instancias (host y Docker) comparten la misma base. Ver [`packages/db`](packages/db/README.md).

- **Contraseña:** se crea una vez en `~/.local/share/social-apis/db-password` (permisos `600`) y
  compose la pasa como secreto. La base escucha solo en `127.0.0.1:5432`.

  ```sh
  (umask 077; head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 40 > ~/.local/share/social-apis/db-password)
  docker compose up -d db
  ```

- **Conexión:** `DATABASE_URL=postgres://social_apis@127.0.0.1:5432/social_apis` y
  `DATABASE_PASSWORD_FILE=~/.local/share/social-apis/db-password`. Sin `DATABASE_URL`, la app
  funciona como antes: seguidos e historial en el navegador.
- **Migraciones:** se aplican solas al arrancar la pasarela.
- **Copias:** el servicio `db-backup` hace un `pg_dump` al día en el volumen
  `social-apis-backups` y guarda los 14 últimos. Restaurar:
  `docker compose exec -T db pg_restore -U social_apis -d social_apis --clean < copia.dump`.
- **Del navegador a la base:** la primera vez que la web encuentra la base, importa lo que ese
  navegador tenía guardado (y lo deja ahí como copia).
- **Archivo:** cada servicio guarda lo que devuelve (perfiles y publicaciones de las cinco
  redes). Se busca con `/api/content/search` (palabras, `"frase"`, `or`, `-sin`, `#hashtag`,
  varios hashtags con `hashtag=a,b` y `hashtag_mode=any|all`, filtros de red, autor, fechas y
  multimedia), `/api/content/profiles`, `/api/content/hashtags` y
  `/api/content/profiles/<red>/<usuario>` (evolución). Lo que nadie ve en
  `CONTENT_RETENTION_DAYS` días (365) se borra cada día, salvo lo de perfiles seguidos.
- **Trabajos en segundo plano** (la pasarela con `JOBS_WORKER=1`, la de Docker): refrescan
  solos lo que se sigue (cada `FOLLOW_REFRESH_MINUTES`, 120) y los canales del **índice de
  Telegram** (cada `INDEX_REFRESH_MINUTES`, 180), con su historia. El índice se empieza
  añadiendo canales en **Recolección → Índice** y crece con los canales que mencionan
  (con al menos `TELEGRAM_INDEX_MIN_SUBSCRIBERS` suscriptores, 1000, hasta `TELEGRAM_INDEX_MAX`,
  500). Lo que traen se guarda en el Archivo y «Para ti» lo enseña al momento. De TikTok solo se
  refresca el perfil (sus vídeos se leen con Chrome y pedirlos solos traería captchas).
- **Recolección** (`/recoleccion`): resumen (publicaciones por día, por red, lo siguiente y los
  errores), recolecciones **programadas** (tendencias de X por país o idioma, populares de
  TikTok por categoría, búsquedas de Threads y perfiles, hashtags, lugares o comunidades sin
  seguirlos; cada 1-24 h, con pausar, ejecutar ya y quitar), lo **seguido**, el **índice** de
  Telegram, la **actividad** (cada ejecución: qué trajo, cuánto tardó o por qué falló) y los
  **ajustes** (intervalos, tamaño del índice, ritmo) y una pausa general. Lo traído queda
  marcado con su origen: el Archivo lo filtra («Origen: Tendencias», `origin=trend`).
- **Usuarios:** sin login todavía; todo es del usuario por defecto. La API ya acepta otro con la
  cabecera `x-user-id` (`GET`/`POST /api/users`).

## Producción

```sh
docker compose up -d --build          # todo
docker compose up -d --build tiktok   # solo un servicio, sin tocar los demás
docker compose ps                     # estado de cada servicio (con su healthcheck)
docker compose logs -f x
```

La imagen lleva Chromium para las cuentas: sin pantalla, el login se muestra dentro de la
web (ver [`packages/browser`](packages/browser/README.md)). El volumen `social-apis-data`
(`/data`) guarda las cuentas y sus sesiones, compartido por los servicios (cada uno escribe solo
lo de su red); la app corre como el usuario `bun`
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

2. El servicio de TikTok de Docker, con la URL del host: ya viene en `docker-compose.yml`
   (`TIKTOK_DELEGATE_URL=http://host.docker.internal:3001`).

Así, la cuenta de TikTok (para buscar) se conecta en «Perfil» de la instancia del host (3001).

## Redes

| Red         | Paquete                                              | Rutas                | Estado                                                                                                            |
| ----------- | ---------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Threads     | [`packages/threads`](packages/threads/README.md)     | `/api/threads/...`   | Disponible                                                                                                        |
| Instagram   | [`packages/instagram`](packages/instagram/README.md) | `/api/instagram/...` | Disponible                                                                                                        |
| X / Twitter | [`packages/x`](packages/x/README.md)                 | `/api/x/...`         | Disponible (sin sesión: perfiles, posts, artículos, comunidades, tendencias, directos, Spaces y deportes)         |
| TikTok      | [`packages/tiktok`](packages/tiktok/README.md)       | `/api/tiktok/...`    | Disponible (sin sesión: perfiles, vídeos, comentarios, explorar y directos; búsqueda con cuenta)                  |
| Telegram    | [`packages/telegram`](packages/telegram/README.md)   | `/api/telegram/...`  | Disponible (sin cuenta: canales públicos con mensajes, búsqueda y comentarios; fichas de grupos, personas y bots) |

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
- **Cuentas de las redes** (en «Perfil»): login asistido en una ventana de Chrome del
  servidor, con la sesión cifrada por el llavero del sistema. Ver
  [`packages/browser`](packages/browser/README.md).
- `DATA_DIR` (por defecto `~/.local/share/social-apis`) guarda las cuentas y los perfiles de
  Chrome. No lo copies ni lo subas a ningún sitio.
