# Arquitectura

Este documento cuenta cómo es el sistema; por qué se decidió cada parte está en
[`docs/adr/`](adr/README.md).

Social APIs lee datos públicos de Threads, Instagram, X, TikTok y Telegram sin las APIs oficiales y los
enseña en una web. Es un monorepo de [Bun](https://bun.sh) con workspaces:

```
apps/
  api/            Pasarela: sirve la web y /api, reenviando cada red a su servicio (o montándola dentro)
  web/            Frontend React (Vite)               → docs/FRONTEND.md
packages/
  core/           Tipos comunes (ApiCatalog, códigos de posts) y core/server: defineApi, errores, cachés y servidor de un servicio
  db/             PostgreSQL (Drizzle): seguidos, historial, archivo y trabajos; lo usa la pasarela
  accounts/       Cuentas: la sesión que envía la extensión, su comprobación y sus rutas
  threads/        Cliente de Threads   ┐
  instagram/      Cliente de Instagram │ cada uno: cliente, tipos crudos, mapeos,
  x/              Cliente de X         │ apiTypes, su API (api.ts) y su servicio (server.ts)
  tiktok/         Cliente de TikTok    │
  telegram/       Cliente de Telegram  ┘
docs/             Esta documentación
```

## Servicios

Cada red es un **servicio independiente**: un proceso con su puerto (`packages/<red>/src/server.ts`,
con `serveNetwork`) que sirve `/api/<red>`, `/api/health` y, si la red tiene cuenta,
`/api/accounts` de esa red (solo ese servicio lee su sesión). Delante, la **pasarela** (`apps/api`) sirve la web y `/api`:

```
                       ┌──▶ threads   :3101 (Docker: threads:3000)
navegador ──▶ pasarela ┼──▶ instagram :3102
   (web + /api)        ├──▶ x         :3103  + sesión de la cuenta de X
                       ├──▶ tiktok    :3104  + sesión de la cuenta de TikTok
                       └──▶ telegram  :3105
```

- **Una sola lista:** las redes del servidor están en `NETWORK_APIS` (`packages/networks`). De
  ahí salen las rutas de la pasarela, los servicios de `bun run start:services` (cada uno en el
  `port` de su `defineApi`), los servidores de fotos y vídeos que admite `/api/download`
  (`mediaHosts`) y los trabajos en segundo plano. `bun run new-network` crea una red y la
  registra; `packages/networks/tests/index.test.ts` comprueba que no falte en ningún sitio.
- **Red a red:** con `<RED>_SERVICE_URL`, o `NETWORK_SERVICE_URL` para todas (`http://{id}:3000`
  en Docker: el servicio se llama como la red), la pasarela reenvía a ese servicio (también en
  streaming: vídeos con `Range`); sin ellas, monta la red en su propio proceso. Sin ninguna, es la app entera en un proceso (`bun run start`): desarrollo y la
  instancia del host.
- **Servicios de la app** (los que no son una red; `bun run new-service <nombre> [--permission
  …]`): se registran solos. `serveService` (`packages/core/src/server/service.ts`) monta sus
  rutas en `/api/<nombre>`, solo con un token válido para él, y su latido dice que tiene rutas
  (`http`: su puerto y el permiso que necesitan, o ninguno para cualquiera con sesión). La
  pasarela escucha los latidos (`apps/api/src/registry.ts`) y reenvía `/api/<nombre>/…` a
  `http://<nombre>:<puerto>` (`SERVICE_URL_TEMPLATE` para cambiarlo) con el token del usuario
  de la petición, y `access.ts` exige el permiso anunciado. No se toca la pasarela: la lista de
  servicios (`APP_SERVICES`, en `packages/contracts/src/registry.ts`, que da a cada uno su
  credencial del bus y lo enseña en Administración) y su entrada en compose las escribe el
  script. Solo vale un nombre que no sea una ruta de la pasarela, una red ni un servicio
  central (`mayBeAppService`), solo desde su propio tema (NATS no deja latir por otro) y solo
  hacia su propio nombre en la red de Docker; se olvida al pararse o tras tres latidos sin
  oírlo (mientras, 503).
- **Cuentas:** `GET /api/accounts` junta las de cada servicio; `/api/accounts/<red>/…` va al
  servicio de esa red, que sabe de qué usuario es la petición por su token (ver «Tokens entre
  servicios»). Cada usuario tiene sus cuentas y cada servicio guarda las suyas en su propio
  fichero (`users/<id>/account-<red>.json`), así que nunca se pisan.
- **Tokens entre servicios:** un servicio de red solo atiende peticiones con un token firmado
  por el servicio `auth` (`apps/auth`) para él: un JWT con Ed25519 (`EdDSA`), de 5 minutos, con
  `aud` (el servicio), `sub` (el usuario, o ninguno), `azp` (quién lo pidió), `iat`, `exp` y
  `jti`. Sin token, con uno caducado, de otro servicio, cambiado o firmado con otra clave: `401
invalid_token` (también con la antigua cabecera `x-social-apis-user`, que ya no existe). Solo
  `/api/health` va sin token.
  - **La pasarela** los pide por el bus (`rpc.auth.token.gateway`) y los guarda hasta un
    minuto antes de que caduquen (`createTokenSource`); cada petición sale con el de su usuario
    (`forward` quita el `Authorization` del cliente). Si uno se rechaza porque las claves
    cambiaron, pide otro y repite una vez lo que se puede repetir (GET, HEAD).
  - **Quién pide** lo dice el tema: cada servicio solo puede publicar en el suyo y el servidor
    NATS sabe quién es por su NKey, así que no hace falta otra clave por servicio. Qué puede
    tener cada uno: `TOKEN_REQUESTERS` y `mayHaveToken` (`packages/contracts`): hoy solo la
    pasarela, y nunca para sí misma ni para `auth`.
  - **Las claves** de firma solo existen en la memoria de `auth` (la privada ni se puede
    exportar): nuevas al arrancar y cada día; la anterior se sigue publicando 10 minutos para
    que sus tokens se puedan comprobar hasta que caduquen. Las públicas van por el bus
    (`rpc.auth.keys` y, cada vez que cambian, `svc.auth.keys`); cada servicio comprueba los
    tokens solo con ellas (`createTokenVerifier`, con `jose`), y una clave que no conoce la pide
    al momento (la misma no más de una vez cada 5 s, y ninguna más de cuatro veces por segundo).
    Un reinicio de `auth` no corta nada: publica sus claves nuevas y la pasarela pide tokens
    nuevos.
  - **Sin bus** se siguen usando los tokens guardados (hasta 5 minutos); cuando caducan, las
    redes aparte responden 503 hasta que vuelve. Sin `auth`, igual. En desarrollo sin NATS
    (`bun run start:services`) los servicios van sin tokens (`SERVICE_TOKENS=off`, que solo vale
    sin `NATS_URL`); un servicio con `NATS_URL` y sin bus rechaza todo en vez de dejarlo pasar.
  - El usuario del token (`sub`) es el de la sesión de la petición: la pasarela lo sabe por la
    cookie (ver «Iniciar sesión»).
- **Fallos aislados:** si un servicio cae o se reinicia, sus rutas responden `503 Service
unavailable` y el resto sigue. `GET /api/health` de la pasarela dice el estado de cada uno.
- **Producción:** `docker-compose.yml`, con un contenedor por servicio desde la misma imagen.
  Solo la pasarela se publica (3010); los servicios hablan por la red interna de compose.
  `docker compose up -d --build <servicio>` actualiza uno sin tocar los demás.

### El bus (NATS) y el vigilante

Las peticiones van por HTTP; lo que los servicios se dicen entre ellos va por un **bus de
mensajes**, NATS (contenedor `nats`, solo en la red interna). Plan completo en
[PROPUESTA_LOGIN_Y_SERVICIOS.md](PROPUESTA_LOGIN_Y_SERVICIOS.md).

- **Contratos** (`packages/contracts`): los temas (`svc.<servicio>.heartbeat`,
  `rpc.watchdog.status`…), el formato de cada mensaje, versionado y comprobado campo a campo al
  llegar (lo que no encaja se descarta), y qué puede publicar y escuchar cada servicio
  (`busAccess`).
- **Credenciales:** cada servicio entra con la suya, una NKey: la semilla es un _Docker secret_
  solo de ese servicio (`/run/secrets/nats_nkey`) y el servidor solo conoce la parte pública,
  que comprueba con un desafío (la semilla no viaja). `bun run nats:setup` las crea en
  `~/.local/share/social-apis/nats/` (permisos 600; las que ya existen no se tocan) y genera
  `nats.conf` con los permisos de `busAccess`. Lo que no está permitido lo rechaza **el propio
  servidor**: un servicio no puede latir en nombre de otro, leer las respuestas de otro ni
  escuchar lo que no es suyo. Tras cambiar permisos: `docker compose kill -s HUP nats` (recarga
  sin cortar conexiones); una suscripción rechazada se reintenta cada 30 s.
- **`packages/service-kit`**, lo que hace cualquier servicio alrededor de su trabajo
  (`startService`; `serveNetwork` y la pasarela ya lo usan): se conecta con su credencial
  (reintentando para siempre si NATS no está), late cada 10 s y se apaga limpio (un último
  latido `stopping`, lo pendiente enviado). Sin `NATS_URL` no hay bus y todo funciona como
  antes (desarrollo, tests).
- **`packages/runtime`**, lo que necesita cualquier proceso del servidor sin depender de nada
  más: su configuración (`readConfig`), el logger y el id de cada petición (ver «Variables de
  entorno» y «Logs»).
- **Latido:** servicio, copia (el nombre de su contenedor: varias réplicas se distinguen),
  versión, cuándo arrancó, memoria y sus **comprobaciones**: quien abre algo de lo que depende
  la registra (`registerCheck`; la base de datos hace un `SELECT 1`), y mientras abre cuenta
  como «aún no se sabe», no como fallo. Late también nada más conectarse y cuando el vigilante
  anuncia que acaba de arrancar.
- **Vigilante** (`apps/watchdog`): escucha todos los latidos y sabe el estado de cada servicio
  y de cada copia: en marcha, con fallos (falla una comprobación, o solo algunas copias van),
  con retraso (le faltan dos latidos), caído (tres: 30 s) o detenido a propósito. Usa su propia
  hora al recibir cada latido, así que un reloj desajustado no hace parecer muerto a nadie.
  Contesta `rpc.watchdog.status` con eso y los últimos 100 cambios (en memoria: se pierden si
  se reinicia). **No reinicia nada**: eso es de Docker (`restart`, healthcheck); darle el socket
  de Docker sería darle el servidor. Su `/health` solo responde bien mientras oye el bus.
- **El servicio `auth`** (`apps/auth`): firma los tokens entre servicios y da sus claves
  públicas (ver «Tokens entre servicios»). Solo habla por el bus; su latido dice si tiene claves.
- **La pasarela** pregunta al vigilante para Administración → Resumen y lo cruza con los
  servicios que debería haber (`apps/api/src/services.ts`): uno que nunca latió sale «sin
  noticias». Sin bus, o si el vigilante no contesta, lo dice y comprueba cada servicio por HTTP
  como antes. Si NATS cae, la app sigue funcionando y todos se reconectan solos al volver.

## Flujo de una petición

```
navegador ──GET /api/x/users/NASA──▶ pasarela (apps/api) ──▶ servicio de X (packages/x/server.ts)
                                        │  middleware: rechaza POST/DELETE de otras webs
                                        ▼
                                   packages/x/api.ts ──▶ fetch.ts ──▶ client.ts ──▶ api.x.com
                                        │                              ▲
                                        │◀── types.ts (crudo) ─────────┘
                                        ▼
                                   map.ts → JSON con la forma de apiTypes.ts
                                        (o la respuesta cruda con ?raw=1)
```

- **Iniciar sesión** (servicio `auth`, `apps/auth/src/login.ts`, con su propia base
  `social_apis_auth`; el segundo factor en `loginSecondFactor.ts`, los enlaces en `loginResets.ts`,
  las sesiones en `loginSessions.ts`, la extensión en `loginPairing.ts`, la entrada en `loginSignIn.ts`, lo que se oye del servicio de usuarios y la limpieza en `loginUserEvents.ts` y lo común en `loginCore.ts`). Sin sesión, la API solo responde `/api/health` y `/api/auth/…`, y la web
  solo enseña la página de entrada (`SignInApp`, que se carga antes que la app).
  - **El navegador solo tiene una cookie** `__Host-session`, `HttpOnly`, `Secure` y
    `SameSite=Strict`, con un valor aleatorio de 256 bits. `auth` guarda solo su SHA-256. La
    sesión se cierra tras un día sin usarse y en todo caso a los 30 días (7 si es administrador).
    También al cerrar sesión, al cambiar la contraseña (las demás), al usar un enlace de reseteo,
    al quitarle el segundo factor y al desactivarlo o borrarlo (con el evento de `users`).
  - **Contraseñas:** al menos 12 caracteres, sin reglas de símbolos (NIST 800-63B). Se rechazan
    las comunes (`apps/auth/data/common-passwords.txt`, de SecLists) y las que contienen el
    `@usuario`. Se guardan con Argon2id (`Bun.password`). Un usuario que no existe tarda lo
    mismo y recibe la misma respuesta que una contraseña mal puesta.
  - **Límites** (en la base de `auth`, así que valen aunque se reinicie): 20 intentos por minuto
    desde una dirección. Tras 5 fallos de un usuario en 15 minutos, una espera que empieza en
    30 s y se dobla con cada fallo, hasta 15 minutos (`429` con `Retry-After`).
    La dirección es la que ve la pasarela: detrás del reenvío de puertos de Docker todas llegan
    desde la del puente, así que hoy ese límite es de 20 intentos por minuto en total (el de
    cada usuario no cambia). Con un proxy delante habrá que fiarse de su `X-Forwarded-For`.
  - **Segundo factor** (TOTP, RFC 6238, cualquier aplicación de autenticación), obligatorio para
    los administradores y opcional para los demás (Perfil → Ajustes → Seguridad, donde también
    se desactiva con la contraseña y un código; un administrador no puede). Uno que no lo tiene entra con una sesión que solo sirve para
    configurarlo (`403 totp_required` para todo lo demás). Se da también a quien pase a ser
    administrador. El secreto se cifra con AES-256-GCM, atado a su usuario, con una clave que no
    está en la base (`bun run auth:setup`, secreto `auth_totp_key`). Un código no vale dos
    veces: se guarda el último paso de 30 s usado. Vienen 10 códigos de recuperación de un solo
    uso (solo su hash). Entre la contraseña y el código, el paso pendiente va en otra cookie
    `HttpOnly` de 5 minutos, que se anula tras 5 códigos mal puestos.
  - **Enlaces de reseteo:** los crea un administrador (Administración → Usuarios → Acceso) para
    un usuario nuevo o uno que olvidó la contraseña. Valen 24 horas y una sola vez, y al usarlo
    se cierran todas las sesiones de ese usuario. El token va en el fragmento (`/reset#…`),
    así que no llega a ningún log. **El primer administrador**, y uno que se haya quedado fuera,
    lo saca en el servidor: `docker compose exec auth bun run apps/auth/src/reset.ts <usuario>
[--remove-totp]`.
  - **La pasarela** pregunta a `auth` por el bus (`rpc.auth.user.<acción>`, solo ella puede) y
    guarda cada sesión 30 s. Cuando `auth` cierra las de alguien lo publica
    (`svc.auth.sessions-revoked`) y la pasarela las olvida al momento. Si `auth` no responde,
    lo último que dijo de una sesión vale 10 minutos (mientras está caído tampoco se puede cerrar
    ninguna). Lo decide todo `currentUser` (`apps/api/src/auth.ts`), y `sessionGuard` responde
    `401` antes de ninguna ruta.
  - **Tus sesiones** (Perfil → Ajustes): cada una con su navegador, desde cuándo y su último uso;
    se puede cerrar una o todas las demás. Un administrador puede cerrar todas las de alguien
    (Administración → Usuarios → Acceso).
  - **Confirmar que eres tú** antes de lo peligroso: borrar datos de la base o copias, crear,
    cambiar o borrar roles, dar o quitar un rol, borrar usuarios y crear enlaces o quitar el
    segundo factor de otro. La pasarela responde `403 reauth_required` (`reauthGuard`, con la
    lista `DANGEROUS` en `apps/api/src/auth.ts`) si la sesión no ha vuelto a poner la contraseña
    (y el código, si lo tiene) en los últimos 10 minutos; la web pide ambos en un diálogo
    (`ReauthDialog`) y repite la petición.
  - **La extensión emparejada:** en el perfil se pide un código de 8 caracteres (10 minutos, un
    solo uso); la extensión lo cambia en `POST /api/auth/pair/use` por un token `ext_…` que solo
    sirve para `GET /api/accounts` y `POST /api/accounts/:red/session` de ese usuario
    (`Authorization: Bearer`). Se ve y se revoca en el perfil, y se borra con el usuario. Los
    códigos fallidos cuentan en los mismos límites que las contraseñas. Sin emparejar, la
    extensión sigue yendo con la cookie de la app de ese navegador.
  - **Cabeceras de seguridad** en todo lo que sirve la pasarela (`apps/api/src/headers.ts`):
    CSP (`script-src 'self'` más el hash del único script en línea de `index.html`, calculado al
    arrancar; nada de `eval`, `connect-src 'self'`, `frame-ancestors 'none'`; imágenes y vídeos
    de `https:`), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
    `Permissions-Policy` y `Cross-Origin-Opener-Policy`. HSTS solo si la petición llegó por
    HTTPS (directa o con `X-Forwarded-Proto` de un proxy).
  - **La recolección** sigue siendo del usuario por defecto: sus peticiones se hacen dentro del
    proceso (`internalRequest`), así que ninguna de fuera puede hacerse pasar por ellas.
  - Todo inicio de sesión, fallo, cierre, cambio de contraseña o de segundo factor y enlace va a
    la auditoría, nunca con contraseñas ni códigos.
  - `Secure` funciona en `http://localhost`; para entrar desde otra máquina hace falta HTTPS
    (un proxy delante de la pasarela).
  - Se sigue comprobando que las peticiones que cambian algo vengan de la propia web (cabecera
    `Origin`).
- **Una API por red, todas iguales.** Cada paquete declara sus endpoints en `src/api.ts` con
  `defineApi` (`@social-apis/core/server`): ruta, parámetros validados, cómo cargar y cómo
  mapear. De ahí salen el router y el catálogo, y el mismo comportamiento en todas: `?raw=1`
  da los datos de la red sin mapear, 404 si no existe (o si el id no puede existir), 400 si
  una opción no es válida (`{ error: 'Invalid sort: use …' }`). La pasarela monta las de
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

| Red       | Sin cuenta                                                                                      | Con cuenta (en «Perfil», `/perfil`)                                                                                           |
| --------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Threads   | GraphQL de la web con el token LSD de una página pública                                        | —                                                                                                                             |
| Instagram | Páginas públicas y su GraphQL; perfiles a través de la búsqueda de Threads                      | —                                                                                                                             |
| X         | GraphQL con token de invitado (`api.x.com`), API REST 1.1 para directos                         | El mismo GraphQL con las cookies de la sesión: búsqueda y sus sugerencias, pestañas de perfil, respuestas, temas en tendencia |
| TikTok    | Páginas y los JSON que responden sin las firmas de su web (lo que las pide, sin hacer)          | Búsqueda                                                                                                                      |
| Telegram  | Páginas públicas de `t.me` (fichas, vista pública de canales, widgets de mensaje y comentarios) | —                                                                                                                             |

Los detalles (endpoints, límites, de dónde sale cada campo) están en el README de cada paquete.

## Sin navegadores

La app no abre Chrome ni ningún navegador, ni delega en otro proceso que lo haga: todo son
peticiones HTTP directas a los endpoints de cada red, como las que hace su web (ver
`CLAUDE.md`). Lo que una red solo da con firmas que no se pueden reproducir sin su web (como
los vídeos relacionados de TikTok) se queda sin hacer y se documenta en el README de la red.

## Cuentas (`packages/accounts`)

Una red puede necesitar una cuenta para algunas cosas (buscar en X o TikTok, las pestañas de un
perfil de X…). El usuario inicia sesión él mismo en la web de la red, en su navegador, y la
extensión (`apps/extension`) o «Pegar sesión» envían sus cookies. La app nunca ve la
contraseña. La red comprueba la sesión con una petición y se guarda en
`DATA_DIR/users/<id>/session-<red>.json` (cada usuario las suyas), que solo lee el servicio
de esa red. La recolección usa las del usuario por defecto. Ver
`packages/accounts/README.md`.

| Ruta                                                                  | Qué hace                                         |
| --------------------------------------------------------------------- | ------------------------------------------------ |
| `GET /api/accounts`                                                   | Estado de cada cuenta (`ok`, `expired`…)         |
| `POST /api/accounts/:network/session`                                 | Conecta con las cookies enviadas (`{ cookies }`) |
| `POST /api/accounts/:network/check` · `DELETE /api/accounts/:network` | Comprobar, desconectar                           |

## Datos

- **PostgreSQL** (servicio `db` de compose), **una base y un usuario por dueño de los datos**:
  - `social_apis` (`packages/db`, la pasarela): lo que cada usuario sigue y su historial (rutas
    `/api/me`, `/api/library/…`), el **contenido que pasa por la app** y los trabajos. Guarda el
    id de cada usuario sin clave ajena: cuando se borra uno, la pasarela lo limpia al recibir el
    evento (`apps/api/src/userEvents.ts`). Las tablas `legacy_users` y `legacy_roles` son las de
    antes del servicio de usuarios, guardadas para poder volver atrás (no se vacían desde la
    administración).
  - `social_apis_users` (`apps/users`, el servicio de usuarios), con su propio usuario de
    PostgreSQL, `social_apis_users`, que solo puede entrar en su base (`bun run db:setup` los
    crea, con su `_test`, y quita a los demás el permiso de entrar en la principal).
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
  señal (`workerSeen`): cualquier instancia sabe así si hay alguno en marcha, aunque no sea ella. Las cifras de la página «Estadísticas» salen de
  `/api/stats` (`?days=7|30|90&network=&tz=`, una sola respuesta). Todo eso sale por `/api/jobs` (resumen,
  `/collectors`, `/targets`, `/schedules`, `/topics`, `/runs`, `/settings`). Un **tema** es la
  misma búsqueda recogida en varias redes: una recolección `search` por red, con la clave
  `q=<búsqueda>`; su página lee lo guardado con `/api/content/search?q=` y sus cifras con
  `/api/content/search/stats`. El
  trabajador sincroniza lo que se sigue con la lista, coge cada 30 s lo que toca
  (`FOR UPDATE SKIP LOCKED`: dos trabajadores nunca hacen lo mismo), pide esas rutas a la propia
  pasarela (así lo traído se guarda como cualquier respuesta) con 3 s entre peticiones a una red,
  dobla la espera tras cada fallo y, en el índice de una red (su `index` en `defineApi`; hoy, el
  de canales de Telegram), comprueba con su `accept` los que se añaden y suma los que mencionan o
  enlazan sus posts guardados (`/api/jobs/indexes` los describe para la web). Al final de cada vuelta mira unas pocas publicaciones de
  perfiles seguidos que su último refresco dejó de traer, aunque caían dentro de lo que trajo:
  pide su propia página (`postPath` de la red) y, si la red dice dos veces «no existe» con al
  menos una hora entre medias, la marca eliminada (`posts.deleted_at`; el Archivo las filtra
  con «Eliminadas» y llevan esa marca). Si vuelve a aparecer, se le quita. «Siguiendo» (`/api/library/feed`) sale de lo guardado al
  momento y se completa con lo que traen las redes. Cada seguido guarda cuándo se vio por
  última vez lo que publica (`follows.seen_at`: al abrir su página o «Siguiendo»); lo
  publicado después es nuevo (`/api/library/unread`: el número junto a «Inicio», en la
  pestaña «Siguiendo», en cada seguido y la marca «Nuevo» en cada publicación).
- **Usuarios** (servicio `users`, `apps/users`): dueño de quién es cada usuario y de qué
  permite cada rol, en su propia base. Cada usuario tiene un `@usuario` único, un rol, sus
  preferencias y puede estar desactivado. La pasarela le pregunta por el bus
  (`rpc.users.<acción>`, solo ella puede; `apps/api/src/users.ts`) y él guarda las reglas de los
  datos: siempre hay un administrador activo (con la fila bloqueada, así dos cambios a la vez no
  dejan ninguno), el usuario por defecto lo sigue siendo, un rol con usuarios no se borra, el de
  administrador no cambia. Quién puede pedir cada cambio (sus permisos, no darse más de lo que
  tiene) lo sigue comprobando la pasarela antes de pedirlo.
  - Cada petición es del usuario de su sesión (ver «Iniciar sesión»); lo decide `currentUser` en
    `apps/api/src/auth.ts` preguntando a `users` (`resolve`: el usuario con los permisos de su
    rol, ninguno si está desactivado). Se guarda 5 s y se olvida al momento con
    cualquier evento de usuarios; si `users` no responde, la última respuesta sirve 10 minutos y
    después, 503 `service_unavailable`.
  - **Eventos** (`evt.users.user-created|user-updated|user-deleted|role-changed.v1`): cada
    cambio escribe el suyo en la tabla `outbox` en la misma transacción, y `outbox.ts` los manda
    en orden hasta que JetStream tiene cada uno (con su id, así uno repetido se guarda una vez):
    un cambio nunca se queda sin su evento aunque el bus no estuviera. JetStream los guarda una
    semana en el _stream_ `EVENTS` (`evt.>`); cada servicio que los escucha tiene su consumidor
    duradero con su nombre (`consumeEvents` de `service-kit`), así que uno parado recibe al
    volver lo que se perdió, y un evento que falla vuelve a los 10 s. Los permisos de NATS solo
    dejan a cada uno usar su consumidor (ni leer el de otro, ni borrar el _stream_).
  - Hoy escucha la pasarela: con `user-deleted` borra sus seguidos, su historial y sus cuentas
    (`DATA_DIR/users/<id>`); con cualquiera, vuelve a preguntar quién es quién.
  - Sin bus (desarrollo sin NATS) no hay usuarios: todo abierto, como sin base de datos.
- **Roles y permisos:**
  - Los **permisos** están en código, en `packages/core/src/permissions.ts` (el servidor y la web
    usan la misma lista): uno por red (`network.<id>`, y `network.*` para todas, también las que
    se añadan), los de las páginas (`archive.view`, `stats.view`, `collect.view`,
    `collect.manage`, `explorer.view`, `accounts.connect`) y uno por parte de la administración
    (`admin.overview`, `admin.networks`, `admin.collection`, `admin.database`,
    `admin.database.destructive`, `admin.users`, `admin.roles`, `admin.audit`). Algunos llevan
    otros (`implies`: borrar en la base de datos necesita verla).
  - Los **roles** están en la tabla `roles` del servicio de usuarios (`apps/users/src/storeRoles.ts`; los usuarios en `store.ts`): `admin` (siempre todos
    los permisos; no se puede cambiar ni borrar, así siempre hay quien gestione el resto),
    `user` (el de los usuarios nuevos; se puede cambiar, no borrar) y los que se creen. Un rol
    que tiene algún usuario no se puede borrar (`users.role` es clave ajena).
  - **Quién puede qué:** una sola tabla de reglas, `apps/api/src/access.ts`, dice qué permisos
    permiten cada ruta (basta uno); `accessGuard` la comprueba antes de cualquier ruta (403
    `forbidden`), también antes de reenviar a los servicios de las redes. Lo que no está en ella
    es de todos (su perfil, ajustes, seguidos, historial). Lo guardado de una red
    (`/api/content/search?network=…`) lo puede leer quien use esa red; todo lo guardado, quien
    tenga el Archivo o la Recolección. Sin base de datos no hay usuarios ni roles: todo abierto.
  - **Sin darse más de lo que se tiene:** solo un administrador da o quita el rol `admin` o
    cambia su propio rol, y quien gestiona roles sin serlo no puede tocar el suyo
    (`mayChangeUser`, `mayChangeRole`).
  - **La web** pide `/api/me` (con los permisos) antes de montarse (`main.tsx`, `lib/access.ts`) y
    deja fuera del menú, de las rutas y de `NETWORKS` lo que el rol no permite; las pestañas de la
    administración son las de sus permisos.
- **`DATA_DIR`** (por defecto `~/.local/share/social-apis`; `/data` en Docker): la sesión de
  cada cuenta y sus datos, por usuario (`users/<id>/session-<red>.json`,
  `users/<id>/account-<red>.json`). **No van a la base**: son secretos de esa instancia. Las
  conectadas antes de haber cuentas por usuario pasan al usuario por defecto al arrancar.
- **Copias** (`apps/backup`, servicio `backup`): `pg_dump` pasado directamente a `age` con la
  clave pública (`BACKUP_RECIPIENT_FILE`; también las post-cuánticas `age1pq1…`), así que nunca
  hay una copia sin cifrar en disco; se sube a Garage (cubo `backups`) y se lee de vuelta para
  comparar su SHA-256 (si no coincide, se borra y falla). Una a la vez; la diaria cuando la
  última diaria tiene un día (lo mira en el almacén cada minuto: un fallo se reintenta y un
  reinicio no hace otra); se quedan 14 diarias y 20 del resto. Los nombres
  (`social_apis-AAAAMMDD-HHMMSS[-motivo].dump.age`, en `packages/contracts`) dicen cuándo y por
  qué. La pasarela pide hacer o borrar una por el bus (`rpc.backup.create`, `rpc.backup.delete`)
  y las lista y descarga del almacén con una clave de **solo lectura**
  (`apps/api/src/backups.ts`); no tiene `pg_dump` ni puede borrar nada en Garage. Sin la clave
  pública, el servicio no hace ninguna copia (nunca una sin cifrar) y su latido lo dice
  (`encryption`), igual que la base (`database`) y el almacén (`storage`).
- **Almacén** (Garage, `infra/garage/garage.toml`, `packages/storage`): compatible con S3, un
  nodo, solo en la red interna, sin compresión (lo guardado va cifrado) y sin API de
  administración (se configura con su línea de comandos: `bun run garage:setup`). Cada servicio
  tiene su clave (`S3_CREDENTIALS_FILE`, un _Docker secret_) con exactamente los permisos de
  `STORAGE_ACCESS` (`packages/storage/src/access.ts`). Las claves las crea Garage y el script
  las escribe directamente en su fichero, sin pasarlas como argumento (no salen en `ps` ni en
  `docker events`).
- **Fotos y vídeos del archivo** (`apps/api/src/mediaArchive.ts`, sus ajustes en `mediaSettings.ts` y `mediaServing.ts` para servirlas, cubo `media`, desactivado por
  defecto; ajustes en `app_settings.media_archive`): cada 30 s, donde está la recolección
  (`JOBS_WORKER=1`), toma de cada red elegida hasta 10 direcciones de lo guardado sin copia (las
  fotos de los posts, las portadas de los vídeos, los vídeos si se pide y, al final, las fotos de
  perfil; lo visto más recientemente primero) y las descarga una a una al ritmo de la recolección
  (`paceMs`, nunca menos que `JOBS_PACE_MS`), solo de los servidores de medios de su red
  (`mediaHosts`, con cada redirección comprobada: `mediaFetch.ts`, lo mismo que `/api/download`).
  Solo acepta `image/*` y `video/*` y corta al pasar del tamaño por fichero aunque el servidor
  no lo diga. Sube cada una comprobada (`uploadVerified`) y la apunta en `media_copies` (por el
  SHA-256 de la dirección; también las que fallaron, que se reintentan al día siguiente hasta 3
  veces, y las descartadas). Si el almacén no responde, la ronda se para sin apuntar nada. Al
  pasar del espacio se borran las más antiguas. Pausar la recolección también la pausa.
  `GET /api/media?url=` sirve la copia de una dirección (con `Range`, para los vídeos), sin
  pedir nunca nada fuera; 404 si no hay, 503 si el almacén no responde. La web
  (`lib/mediaCopies.ts`) la pide para cualquier `<img>` o `<video>` cuyo enlace falle, solo si
  `GET /api/config` dice `media_copies`. `media_copies` no se vacía con las tablas ni al
  reiniciar la base: se vacía con su botón, que borra también los ficheros.
- **Administración** (`apps/api/src/admin.ts`, `/api/admin/*`, la página `/admin`; sus partes en
  `adminUsers.ts`, `adminRoles.ts` y `adminDatabase.ts`): para quien tenga alguno de sus
  permisos, cada parte con el suyo (`access.ts`). Todo lo que cambia algo pasa por `audited()`
  (`adminCommon.ts`), que lo apunta
  en `audit_log` (quién, qué, sobre qué, detalles sin secretos y si funcionó). Los ajustes de la
  app que se cambian desde ahí van en `app_settings`.
  - **Redes y endpoints desactivados** (`apps/api/src/appConfig.ts`): la pasarela responde 503
    (`network_disabled`, `endpoint_disabled`) antes de llegar a la red o a su servicio (el
    catálogo sigue respondiendo), la recolección se los salta y la web los oculta: carga
    `GET /api/config` antes de montarse (`main.tsx`), así que el menú cambia al recargar.
  - **Recolección:** sus ajustes y la pausa (`PUT /api/jobs/settings`) necesitan
    `admin.collection`, y quedan en la auditoría.
  - **Base de datos:** tamaño y filas de cada tabla; vaciar una (lista cerrada: nunca `users`,
    y se avisa de las que se vacían con ella), borrar el contenido antiguo o todo, reiniciar
    (todo menos los usuarios) y `VACUUM ANALYZE`. Lo que borra pide escribir el nombre (la tabla
    o la base, comprobado también en el servidor) y hace antes una copia, salvo que se desmarque
    (queda `without_backup` en la auditoría); si la copia falla, no se borra nada (409).
  - **Usuarios:** crear, cambiar nombre, `@usuario` o rol, desactivar y borrar (con sus seguidos,
    historial y cuentas). El administrador ve todo lo de cada uno y gestiona sus cuentas:
    `/api/admin/users/<id>/accounts/…` es `/api/accounts/…` hecho como ese usuario (mismas rutas
    y servicios; la sesión que se envía nunca se registra).
  - **Roles:** crear (empezando con los permisos de otro), cambiar nombre, descripción y
    permisos, y borrar los que nadie tiene.

## Variables de entorno

Cada app las lee en un solo sitio, su `src/config.ts` (las librerías, en el suyo, cuando se
piden), con `readConfig` de `packages/runtime`: tienen tipo y se comprueban al arrancar. Un valor
que no tiene sentido (un puerto `x`, `JOBS_WORKER=sí`, una URL sin `http`) para el servicio en
el acto con todos los problemas juntos, nombrando la variable y nunca su valor. Los secretos
nunca son variables: siempre un fichero (`…_FILE`).

| Variable                                          | Para qué                                                                                                                                                    |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                                            | Puerto de la pasarela (3001) o de un servicio (el de su `defineApi`); 3000 en Docker                                                                        |
| `<RED>_SERVICE_URL`, `NETWORK_SERVICE_URL`        | En la pasarela: dirección del servicio de una red (`X_SERVICE_URL`…) o de todas con `{id}` (`http://{id}:3000`). Sin ellas, la red va dentro de la pasarela |
| `DATA_DIR`                                        | Carpeta de datos                                                                                                                                            |
| `WEB_DIST`                                        | Web compilada que sirve el servidor (por defecto `apps/web/dist`)                                                                                           |
| `DEBUG=1`                                         | Escribe en el log las consultas a cada red (es `LOG_LEVEL=debug`)                                                                                           |
| `LOG_LEVEL`                                       | `debug`, `info` (por defecto), `warn`, `error` o `silent`. En los tests (`bun test`), `silent` salvo que se pida otro                                         |
| `LOG_FORMAT`                                      | `json` (una línea JSON por evento, lo de producción) o `text` (legible; lo de por defecto en una terminal)                                                  |
| `SERVICE_URL_TEMPLATE`                            | En la pasarela: dónde está un servicio de la app (`http://{name}:{port}`)                                                                                   |
| `PUBLIC_URL`, `TOTP_KEY_FILE`                     | En `auth`: la dirección de la app para los enlaces de contraseña y la clave que cifra los segundos factores                                                 |
| `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE`        | En `backup`: la base de la que se hace la copia (`db`, 5432, `social_apis`, `social_apis`)                                                                  |
| `API_URL`                                         | Solo en desarrollo: adónde reenvía Vite `/api`                                                                                                              |
| `DATABASE_URL`, `DATABASE_PASSWORD_FILE`          | En la pasarela: la base de datos (sin contraseña en la URL) y el fichero con la contraseña                                                                  |
| `TEST_DATABASE_URL`                               | Tests de `packages/db` contra una base de pruebas (se vacía)                                                                                                |
| `S3_ENDPOINT`, `S3_REGION`, `S3_CREDENTIALS_FILE` | El almacén (`http://garage:3900`, `garage`) y la clave de este servicio (id y secreto, una línea cada uno). Sin ellas, sin almacén                          |
| `BACKUP_RECIPIENT_FILE`                           | En el servicio `backup`: la clave pública de age con la que se cifran las copias                                                                            |
| `TEST_S3_ENDPOINT`, `TEST_S3_SECRETS_DIR`         | Tests de integración del almacén contra un Garage de pruebas (ver el README, «Copias de seguridad»)                                                         |
| `NATS_URL`, `NATS_NKEY_FILE`                      | El bus (`nats://nats:4222` en Docker) y la semilla de la credencial de este servicio. Sin `NATS_URL`, sin bus                                               |
| `INSTANCE_ID`                                     | Nombre de esta copia del servicio en sus latidos (por defecto, el del equipo o contenedor)                                                                  |
| `APP_VERSION`                                     | Versión que dicen sus latidos (`dev` si no se da)                                                                                                           |
| `TEST_NATS_URL`, `TEST_NATS_SECRETS_DIR`          | Tests de integración del bus contra un NATS de pruebas (ver el README, «Bus»)                                                                               |
| (ruta) `/api/download?url=&name=`                 | En la pasarela: una foto o vídeo de un post como descarga, solo de los servidores de imágenes de las redes (twimg, cdninstagram, fbcdn, telesco.pe, TikTok) |
| `CONTENT_RETENTION_DAYS`                          | En la pasarela: días sin verse tras los que se borra contenido guardado (365)                                                                               |
| `JOBS_WORKER`                                     | `1`: esta pasarela hace los trabajos en segundo plano                                                                                                       |
| `FOLLOW_REFRESH_MINUTES`, `INDEX_REFRESH_MINUTES` | Cada cuánto se refresca lo seguido (120) y los canales del índice (180)                                                                                     |
| `INDEX_MAX`, `INDEX_MIN_SIZE`                     | Tamaño máximo de cada índice (500) y tamaño mínimo (suscriptores, seguidores…) para entrar (1000)                                                           |
| `JOBS_PACE_MS`                                    | Espera entre dos peticiones del trabajador a la misma red (3000)                                                                                            |

## Logs

Todos los servicios escriben con el logger de `packages/runtime` (`log`, o
`log.child({ component })`), nunca con `console` (lo comprueba el lint; solo los scripts y los
programas que se ejecutan a mano, como `reset.ts`, escriben para quien los ejecuta). En
producción, una línea JSON por evento:

```json
{"at":"…","level":"info","service":"gateway","msg":"Request","request_id":"…","component":"http","method":"GET","path":"/api/x/users/NASA","status":200,"ms":412}
```

- **Id de petición:** la pasarela da a cada petición un id (`x-request-id`, o el que traiga si
  tiene forma de id), lo devuelve en la respuesta y lo pasa a los servicios a los que la
  reenvía; todo lo que se escribe mientras se responde lleva ese `request_id`, así que
  `docker compose logs | grep <id>` sigue una petición por todos los servicios.
- **Una línea por petición** a `/api` (método, ruta sin la query, estado y milisegundos); no las
  de los ficheros de la web ni `/api/health`.
- **Secretos:** un campo con nombre de secreto (contraseñas, tokens, cookies, sesiones,
  semillas, claves privadas, códigos de un solo uso…) sale como `[hidden]`, a cualquier
  profundidad. Aun así, nunca se pasa al log una petición entera ni lo que llega de una red.
- **Errores:** su mensaje siempre; la traza solo en el nivel `error`.

## Forma común de un paquete de red

```
packages/<red>/src/
  consts.ts      URL, user agent, tiempos
  client.ts      cómo se habla con la red: su NetworkError, token/sesión, caché, petición
  fetch.ts       una función por recurso: datos crudos, o null si no existe
  types.ts       tipos de lo que responde la red
  map.ts         de lo crudo a la forma de la API
  apiTypes.ts   tipos de las respuestas, para la web
  api.ts         sus endpoints (defineApi): rutas + catálogo
  store.ts       sus publicaciones y perfiles en el formato común que se guarda (archivo)
  server.ts      su servicio independiente (serveNetwork): puerto, API, su cuenta y startRecorder()
  index.ts       exporta <red>Api, su error y lo que usen otros paquetes
packages/<red>/tests/
  <fichero>.test.ts   tests sin red de src/<fichero>.ts (map.test.ts, api.test.ts…)
```

Algunas redes tienen además piezas propias: `queries.ts` (ids de consultas GraphQL de Threads
y X), `search.ts`, `account-*.ts` (lo que se hace con la sesión de una cuenta), `graphql.ts`
(Instagram), `places.ts` (países de X).
