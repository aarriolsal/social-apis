# Arquitectura

Social APIs lee datos públicos de Threads, Instagram, X, TikTok y Telegram sin las APIs oficiales y los
enseña en una web. Es un monorepo de [Bun](https://bun.sh) con workspaces:

```
apps/
  api/            Pasarela: sirve la web y /api, reenviando cada red a su servicio (o montándola dentro)
  web/            Frontend React (Vite)               → docs/FRONTEND.md
packages/
  core/           Tipos comunes (ApiCatalog, códigos de posts) y core/server: defineApi, errores, cachés y servidor de un servicio
  db/             PostgreSQL (Drizzle): usuarios, seguidos e historial; lo usa la pasarela
  browser/        Cuentas: Chrome con perfil propio por red, login asistido, Chrome sin ventana (CDP)
  threads/        Cliente de Threads   ┐
  instagram/      Cliente de Instagram │ cada uno: cliente, tipos crudos, mapeos,
  x/              Cliente de X         │ api-types, su API (api.ts) y su servicio (server.ts)
  tiktok/         Cliente de TikTok    │
  telegram/       Cliente de Telegram  ┘
docs/             Esta documentación
```

## Servicios

Cada red es un **servicio independiente**: un proceso con su puerto (`packages/<red>/src/server.ts`,
con `serveNetwork`) que sirve `/api/<red>`, `/api/health` y, si la red tiene cuenta,
`/api/accounts` de esa red (con su Chrome: el perfil de una cuenta solo lo puede abrir un
proceso). Delante, la **pasarela** (`apps/api`) sirve la web y `/api`:

```
                       ┌──▶ threads   :3101 (Docker: threads:3000)
navegador ──▶ pasarela ┼──▶ instagram :3102
   (web + /api)        ├──▶ x         :3103  + cuenta de X (Chrome)
                       ├──▶ tiktok    :3104  + cuenta de TikTok (Chrome) ──▶ instancia del host
                       └──▶ telegram  :3105
```

- **Red a red:** con `<RED>_SERVICE_URL` la pasarela reenvía a ese servicio (también en
  streaming: vídeos con `Range` y el login remoto); sin ella, monta la red en su propio
  proceso. Sin ninguna, es la app entera en un proceso (`bun run start`): desarrollo y la
  instancia del host.
- **Cuentas:** `GET /api/accounts` junta las de cada servicio; `/api/accounts/<red>/…` va al
  servicio de esa red. Cada servicio guarda los datos de su cuenta en su propio fichero
  (`account-<red>.json`), así que nunca se pisan.
- **Fallos aislados:** si un servicio cae o se reinicia, sus rutas responden `503 Service
unavailable` y el resto sigue. `GET /api/health` de la pasarela dice el estado de cada uno.
- **Producción:** `docker-compose.yml`, con un contenedor por servicio desde la misma imagen.
  Solo la pasarela se publica (3010); los servicios hablan por la red interna de compose.
  `docker compose up -d --build <servicio>` actualiza uno sin tocar los demás.

## Flujo de una petición

```
navegador ──GET /api/x/users/NASA──▶ pasarela (apps/api) ──▶ servicio de X (packages/x/server.ts)
                                        │  middleware: rechaza POST/DELETE de otras webs
                                        ▼
                                   packages/x/api.ts ──▶ fetch.ts ──▶ client.ts ──▶ api.x.com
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
- **Una API por red, todas iguales.** Cada paquete declara sus endpoints en `src/api.ts` con
  `defineApi` (`@social-apis/core/server`): ruta, parámetros validados, cómo cargar y cómo
  mapear. De ahí salen el router y el catálogo, y el mismo comportamiento en todas: `?raw=1`
  da los datos de la red sin mapear, 404 si no existe (o si el id no puede existir), 400 si
  una opción no es válida (`{ error: 'Invalid sort: use …' }`). La pasarela tiene la lista
  `NETWORK_APIS`.
- **Errores.** Todos los clientes lanzan `NetworkError` (`XApiError`… son subclases) con un
  código común, que cada servicio traduce igual (`createServer`): `502` si la red responde
  con un error, `503` si limita o pide login o captcha (con `retry_after`), `504` si no
  responde, `412` si hace falta una cuenta (`account_required`, `session_expired`), `409` si
  la cuenta está ocupada. El cuerpo siempre es `{ error, message? }`.
- **Caché.** Cada cliente guarda las respuestas unos minutos en memoria (`createCache`) y
  renueva su token o sesión cuando caduca o la red lo rechaza (`renewable`); la web guarda las
  de la sesión del navegador (`apps/web/src/lib/api.ts`). En los dos lados, las peticiones
  iguales en curso se comparten.
- **Catálogo.** `GET /api/<red>` devuelve su `ApiCatalog` (generado desde `src/api.ts`):
  rutas, parámetros con ejemplos y si aceptan `?raw=1`. El explorador de la web (`/explorer`) lo
  lee para documentarlas y probarlas.

## Cómo obtiene los datos cada red

| Red       | Sin cuenta                                                                                      | Con cuenta (en «Perfil», `/perfil`)                                  |
| --------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Threads   | GraphQL de la web con el token LSD de una página pública                                        | —                                                                    |
| Instagram | Páginas públicas y su GraphQL; perfiles a través de la búsqueda de Threads                      | —                                                                    |
| X         | GraphQL con token de invitado (`api.x.com`), API REST 1.1 para directos                         | Búsqueda: se hace en su Chrome sin ventana, que firma las peticiones |
| TikTok    | Páginas y JSON públicos; lo firmado, en Chrome sin ventana                                      | Búsqueda                                                             |
| Telegram  | Páginas públicas de `t.me` (fichas, vista pública de canales, widgets de mensaje y comentarios) | —                                                                    |

Los detalles (endpoints, límites, de dónde sale cada campo) están en el README de cada paquete.

## Cuentas (`packages/browser`)

Una red puede necesitar una cuenta para algunas cosas (buscar en X o TikTok). La cuenta se
conecta en un Chrome con un perfil propio por red, en el que el usuario inicia sesión él
mismo: la app no ve ni guarda la contraseña de la red. Las cookies quedan cifradas en el perfil
de Chrome dentro de `DATA_DIR`. Sin pantalla (Docker), la página de login se transmite a la web
(`/api/accounts/:network/remote/*`). Ver `packages/browser/README.md`.

| Ruta                                                                                    | Qué hace                                 |
| --------------------------------------------------------------------------------------- | ---------------------------------------- |
| `GET /api/accounts`                                                                     | Estado de cada cuenta (`ok`, `expired`…) |
| `POST /api/accounts/:network/connect`                                                   | Abre el login de la red                  |
| `GET /api/accounts/:network/remote/stream` · `POST …/remote/input`                      | Login dentro de la web                   |
| `POST /api/accounts/:network/check` · `POST …/cancel` · `DELETE /api/accounts/:network` | Comprobar, cancelar, desconectar         |

## TikTok a través del host

En Docker, TikTok contesta con captchas al Chromium del contenedor. Con
`TIKTOK_DELEGATE_URL=http://host.docker.internal:3001`, lo que en TikTok necesita navegador se
pide a otra instancia de la app que corre en el host (`packages/tiktok/src/delegate.ts`), que
contesta con los datos crudos (`?raw=1`). La cuenta de TikTok se conecta en esa instancia.

## Datos

- **PostgreSQL** (`packages/db`, servicio `db` de compose): usuarios, lo que cada uno sigue y su
  historial (rutas `/api/me`, `/api/users`, `/api/library/…` de la pasarela), y el **contenido
  que pasa por la app**. Las dos instancias comparten la base.
- **Archivo:** cada endpoint con `store` (en `api.ts` de cada red, con las funciones de
  `store.ts`) dice qué perfiles y publicaciones hay en su respuesta, en un formato común
  (`ProfileRecord`, `PostRecord` de `core/server`). `defineApi` los pasa, después de responder
  y sin esperar, al grabador que pone `startRecorder()` (en cada servicio y en la pasarela), que
  los guarda con sus hashtags, menciones, enlaces y una anotación de sus cifras por hora. La
  pasarela busca en todo eso (`/api/content/…`) y borra a diario lo que lleva
  `CONTENT_RETENTION_DAYS` sin verse. Migraciones versionadas en `packages/db/drizzle`, aplicadas
  al arrancar con un bloqueo (`pg_advisory_lock`) para que dos instancias no migren a la vez.
  Sin `DATABASE_URL` la web guarda eso en el navegador (`localStorage`), como antes.
- **Trabajos en segundo plano** (`apps/api/src/worker.ts`, con `JOBS_WORKER=1`; tabla
  `crawl_targets`): cada red dice en su `api.ts` qué rutas refrescan cada cosa seguible
  (`refresh`), qué más se puede recoger con horario (`collect`: tendencias, búsquedas) y, en
  Telegram, cómo leer hacia atrás un canal del índice (`backfill`). Las tareas son lo seguido
  (`follow`), el índice (`seed`, `discovered`) y las recolecciones creadas en la página
  **Recolección** (`schedule`, con su nombre y valores). Cada ejecución queda en `crawl_runs`
  (30 días) y los ajustes cambiados desde la web en `job_settings` (por encima de las variables
  de entorno; el ritmo nunca baja de `JOBS_PACE_MS`). El trabajador deja en cada vuelta su
  señal (`workerSeen`): cualquier instancia sabe así si hay alguno en marcha, aunque no sea ella. Todo eso sale por `/api/jobs` (resumen,
  `/collectors`, `/targets`, `/schedules`, `/runs`, `/settings`). El
  trabajador sincroniza lo que se sigue con la lista, coge cada 30 s lo que toca
  (`FOR UPDATE SKIP LOCKED`: dos trabajadores nunca hacen lo mismo), pide esas rutas a la propia
  pasarela (así lo traído se guarda como cualquier respuesta) con 3 s entre peticiones a una red,
  dobla la espera tras cada fallo y, en el índice de Telegram, comprueba y añade los canales que
  mencionan los mensajes guardados. «Para ti» (`/api/library/feed`) sale de lo guardado al
  momento y se completa con lo que traen las redes.
- **Usuarios sin login:** todo lo personal lleva `user_id`. Cada petición es del usuario por
  defecto, o del de la cabecera `x-user-id`. Con login, solo cambiará cómo se decide el usuario
  de la petición, no las tablas.
- **`DATA_DIR`** (por defecto `~/.local/share/social-apis`; `/data` en Docker): perfiles de
  Chrome de las cuentas y los datos de cada cuenta (`account-<red>.json`). **No van a la base**:
  describen un perfil de Chrome concreto de esa instancia (el host y Docker tienen los suyos), y
  con usuarios de verdad harán falta perfiles por usuario.
- **Copias:** `pg_dump` diario en el volumen `social-apis-backups` (14 últimas).

## Variables de entorno

| Variable                                                                | Para qué                                                                                                                                                             |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                                                                  | Puerto de la pasarela (3001) o de un servicio (3101-3105); 3000 en Docker                                                                                            |
| `<RED>_SERVICE_URL`                                                     | En la pasarela: dirección del servicio de esa red (`THREADS_SERVICE_URL`, `INSTAGRAM_…`, `X_…`, `TIKTOK_…`, `TELEGRAM_…`). Sin ella, la red va dentro de la pasarela |
| `DATA_DIR`                                                              | Carpeta de datos                                                                                                                                                     |
| `WEB_DIST`                                                              | Web compilada que sirve el servidor (por defecto `apps/web/dist`)                                                                                                    |
| `DEBUG=1`                                                               | Escribe en el log las consultas a cada red                                                                                                                           |
| `TIKTOK_DELEGATE_URL`                                                   | Instancia que hace lo de TikTok que necesita navegador                                                                                                               |
| `CHROME_BIN`, `CHROME_FLAGS`, `CHROME_PASSWORD_STORE`, `ACCOUNTS_LOGIN` | Chrome de las cuentas (ver `packages/browser`)                                                                                                                       |
| `API_URL`                                                               | Solo en desarrollo: adónde reenvía Vite `/api`                                                                                                                       |
| `DATABASE_URL`, `DATABASE_PASSWORD_FILE`                                | En la pasarela: la base de datos (sin contraseña en la URL) y el fichero con la contraseña                                                                           |
| `TEST_DATABASE_URL`                                                     | Tests de `packages/db` contra una base de pruebas (se vacía)                                                                                                         |
| (ruta) `/api/download?url=&name=`                                       | En la pasarela: una foto o vídeo de un post como descarga, solo de los servidores de imágenes de las redes (twimg, cdninstagram, fbcdn, telesco.pe, TikTok)          |
| `CONTENT_RETENTION_DAYS`                                                | En la pasarela: días sin verse tras los que se borra contenido guardado (365)                                                                                        |
| `JOBS_WORKER`                                                           | `1`: esta pasarela hace los trabajos en segundo plano                                                                                                                |
| `FOLLOW_REFRESH_MINUTES`, `INDEX_REFRESH_MINUTES`                       | Cada cuánto se refresca lo seguido (120) y los canales del índice (180)                                                                                              |
| `TELEGRAM_INDEX_MAX`, `TELEGRAM_INDEX_MIN_SUBSCRIBERS`                  | Tamaño máximo del índice de Telegram (500) y suscriptores mínimos para entrar (1000)                                                                                 |
| `JOBS_PACE_MS`                                                          | Espera entre dos peticiones del trabajador a la misma red (3000)                                                                                                     |

## Forma común de un paquete de red

```
packages/<red>/src/
  consts.ts      URL, user agent, tiempos
  client.ts      cómo se habla con la red: su NetworkError, token/sesión, caché, petición
  fetch.ts       una función por recurso: datos crudos, o null si no existe
  types.ts       tipos de lo que responde la red
  map.ts         de lo crudo a la forma de la API
  api-types.ts   tipos de las respuestas, para la web
  api.ts         sus endpoints (defineApi): rutas + catálogo
  store.ts       sus publicaciones y perfiles en el formato común que se guarda (archivo)
  server.ts      su servicio independiente (serveNetwork): puerto, API, su cuenta y startRecorder()
  index.ts       exporta <red>Api, su error y lo que usen otros paquetes
  *.test.ts      tests sin red
```

Algunas redes tienen además piezas propias: `queries.ts` (ids de consultas GraphQL de Threads
y X), `search.ts`, `account.ts`/`account-search.ts` (lo que se hace con una cuenta en Chrome),
`delegate.ts` (TikTok vía host), `graphql.ts` (Instagram), `places.ts` (países de X).
