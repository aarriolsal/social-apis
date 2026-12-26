# CLAUDE.md

APIs no oficiales de Threads, Instagram, X y TikTok (sin las APIs oficiales) y una web para
explorar sus datos. Monorepo de Bun: `apps/api` (servidor Hono), `apps/web` (React + Vite),
`apps/extension` (extensión del navegador que envía a la app la sesión de una red),
`packages/<red>` (un cliente por red), `packages/accounts` (sesiones de las cuentas),
`packages/core` (tipos comunes), `packages/runtime` (configuración, logs e id de petición de
todos los servicios).

Documentación: `docs/ARCHITECTURE.md` (todo el sistema), `docs/FRONTEND.md` (la web),
`docs/ADDING_A_NETWORK.md` (añadir una red), `docs/adr/` (por qué se decidió cada cosa: léelo
antes de cambiar una regla, y si la cambias escribe un ADR nuevo) y el `README.md` de cada
paquete (sus endpoints, límites y de dónde sale cada dato). Mantenlos al día cuando cambies algo
de lo que cuentan.

## Comandos

```sh
bun install
bun run dev                     # API en :3001 + web en :5173 (Vite reenvía /api)
bun run typecheck               # tsc de todos los paquetes
bun test                        # tests (sin red; los de integración se saltan)
bun run test:integration        # todos, con PostgreSQL, NATS y Garage de prueba en contenedores
bun run lint                    # oxlint de todo el repo, con tipos (.oxlintrc.json)
bun run lint:baseline           # quita de la línea base del lint los ficheros que ya cumplen
bun run names                   # comprueba los nombres de los ficheros (ver «Convenciones»)
bun run tests:check             # cada fichero de código tiene su test (ver «Tests»)
bun run check                   # lo que comprueba la CI: formato, lint, línea base, tipos, tests y build
bun run format                  # Prettier (sin ;, comillas simples, 140 columnas)
bun run build                   # web en apps/web/dist
bun run start                   # todo en un proceso: pasarela + todas las redes (PORT, por defecto 3001)
bun run start:services          # un proceso por red (el puerto de su defineApi) + la pasarela
bun run new-network <id> --type media|text   # una red nueva, ya registrada en todos los sitios
bun run new-service <nombre> [--permission <permiso>]   # un servicio de la app en /api/<nombre>
bun run nats:setup              # credenciales del bus (NATS) de cada servicio y nats.conf
bun run garage:setup            # Garage: secreto, nodo, cubos y una clave por servicio
bun run db:setup                # una base y un usuario de PostgreSQL por servicio (users, auth)
bun run auth:setup              # la clave que cifra los segundos factores (TOTP)
```

Si `bun` no está en el PATH: `npx -y bun …`. Antes de dar algo por terminado: `bun run check` y
`bun run test:integration` limpios, y probarlo en el navegador si toca la web.

## Cómo está hecho

- **Paquete de una red** (`packages/<red>/src`), igual en todas: `client.ts` (su `NetworkError`,
  token/sesión con `renewable`, caché con `createCache`), `fetch.ts` (datos crudos o `null`),
  `types.ts`, `map.ts` (con `map<Parte>.ts` al lado si crece, como `mapLive.ts` en X; un mapeo
  no importa el cliente), `apiTypes.ts` (tipos para la web, `ReturnType` de los mapeos) y
  `api.ts` (sus endpoints con `defineApi`/`endpoint`/`param` de `@social-apis/core/server`: de
  ahí salen las rutas, la validación, `?raw=1` y el catálogo). No escribas rutas Hono a mano ni
  traduzcas errores por red: `apps/api` monta `NETWORK_APIS` (`packages/networks`, la única
  lista de redes del servidor) y traduce `NetworkError` igual para todas. Rutas con los mismos
  nombres en todas las redes (`/users/:username`, `/posts/:id`, `/search?q=`…). Una red nueva
  se crea con `bun run new-network` y el test de `packages/networks` comprueba que está en
  todos los sitios.
- **Servicios**: cada red es un servicio independiente (`src/server.ts`, con `serveNetwork`);
  `apps/api` es la pasarela, que reenvía a `<RED>_SERVICE_URL` (o `NETWORK_SERVICE_URL`, con
  `{id}`) o monta la red dentro si no está. Las cuentas de una red las gestiona su servicio (solo él lee su sesión).
  Un servicio que no es una red se crea con `bun run new-service` (`serveService`) y se
  registra solo: su latido dice su puerto y su permiso, y la pasarela reenvía `/api/<nombre>`
  (`apps/api/src/registry.ts`); no le añadas rutas a mano en la pasarela.
- **Bus (NATS)**: lo que los servicios se dicen entre ellos (latidos; luego eventos y trabajos),
  nunca las respuestas grandes. Temas, formato de los mensajes y permisos de cada servicio solo
  en `packages/contracts` (los mensajes se comprueban al llegar con su `parse…`); todo servicio
  arranca con `startService` de `packages/service-kit` (bus con su credencial, latido, apagado
  limpio) y registra con `registerCheck` lo que necesita. Un servicio nuevo: su entrada en
  `busAccess` si necesita más que lo básico, `bun run nats:setup` y su secreto en compose. Entre
  servicios por HTTP, siempre con token (`createTokenSource` para pedirlo, `createTokenVerifier`
  para comprobarlo; quién puede pedir qué, en `mayHaveToken`). El
  vigilante (`apps/watchdog`) solo mira y avisa, nunca reinicia ni toca Docker.
- **Almacén (Garage, S3)**: ficheros pesados con `packages/storage` (`uploadVerified` comprueba
  cada subida); qué puede cada servicio en cada cubo, solo en `STORAGE_ACCESS`. Las copias de la
  base (`apps/backup`) van siempre cifradas con age: en el servidor solo la clave pública; nunca
  una copia sin cifrar ni la clave privada en el servidor o en el repo. Las fotos y vídeos del
  archivo (cubo `media`, `apps/api/src/mediaArchive.ts`) solo se copian si un administrador lo
  activa, solo de los `mediaHosts` de cada red (`mediaFetch.ts`) y al ritmo de la recolección;
  `/api/media` sirve lo copiado y nunca pide nada fuera.
- **Usuarios y roles**: del servicio `users` (`apps/users`, su propia base `social_apis_users`
  y su propio usuario de PostgreSQL); la pasarela le pregunta por el bus (`apps/api/src/users.ts`)
  y cada cambio es un evento (outbox + JetStream, `consumeEvents`). Lo que otro servicio guarde
  de un usuario va por id, sin clave ajena, y se limpia con el evento `user-deleted`.
- **Base de datos** (`packages/db`, PostgreSQL + Drizzle): seguidos e historial (la
  pasarela) y el archivo del contenido que pasa por la app (cada servicio lo guarda: endpoints
  con `store`, funciones en `store.ts` de cada red, `startRecorder()` en `server.ts`). Los
  trabajos en segundo plano (`apps/api/src/worker.ts`, `JOBS_WORKER=1`; página «Recolección»)
  usan el `refresh`, `collect`, `backfill` e `index` que cada red declara en `defineApi` (`collect`
  solo con lo que se lee sin cuenta, salvo la búsqueda `search` marcada `account: true`, que un
  tema solo usa si el usuario elige esa red a mano); nunca piden más rápido que `JOBS_PACE_MS` ni
  rotan IPs o cuentas. Para cambiar el esquema: editar `src/schema.ts` y `bun run generate`
  en el paquete (escribe la migración en `drizzle/`, que se aplica sola al arrancar). Todo lo
  personal lleva `user_id`. Nunca guardar ahí cookies ni sesiones de las cuentas.
- **Web**: cada red vive en `apps/web/src/networks/<red>/` y exporta su `NetworkDefinition`
  desde `index.tsx` (contrato en `networks/types.ts`); `networks/index.ts` las registra. Menú,
  rutas, inicio, buscadores, búsqueda general, «Para ti», tendencias, directos y cuentas se
  construyen a partir de ellas: no añadas `if (network === 'x')` fuera de la carpeta de la red;
  añade un campo a la definición. Cada red tiene un **tipo** (`media`: Instagram, TikTok;
  `text`: X, Threads, Telegram) y sus páginas de perfil y de post son las comunes de su tipo
  (`pages/NetworkProfile.tsx`, `pages/NetworkPost.tsx`): la red solo dice qué enseñan en
  `networks/<red>/pages.ts` (`defineProfile`, `definePost`, con huecos para lo propio). Lo que
  una red tenga de más en sus posts va a `FeedEntry`/`FeedPost`, para que lo tengan todas.
- La web solo pide a la API desde `lib/` (`apiGet`, `apiSend`, `useApi`… de `lib/api.ts`; el lint
  no deja usar `fetch` fuera). Lo que responde nuestra propia API se lee con `ownAnswer` de
  `lib/api.ts`; un texto cuya clave solo se sabe al ejecutar, con `textOf` de `lib/i18n.ts`.
- Dependencias de la web: `app → pages → networks → components, lib`. `components/` y `lib/`
  no conocen las redes (salvo `components/library`, vía `networks/registry.ts`, que no importa
  ninguna red). Una red no importa
  de otra.
- Publicaciones de cualquier red: `FeedEntry` (`lib/feed.ts`), creadas por `<red>Entry()` en
  `networks/<red>/feed.ts`. Listas de varias redes: `Source` + `useSources` + `interleave`
  (`lib/sources.ts`).
- CSS: `styles/{base,components,app,pages}.css` y `networks/<red>/styles.css` (lo que solo usa
  esa red). Variables en `base.css`; el color de la red actual en `--network`. Nada de colores
  fijos para texto o fondos: las variables tienen valor en modo claro y oscuro (estados:
  `--ok-text`/`--ok-bg`, `--warn-*`, `--danger-*`), y todo texto debe tener al menos 4,5:1 de
  contraste en los dos; compruébalo en el navegador en ambos modos.

## Convenciones

- Interfaz en español e inglés: sus textos van en `apps/web/src/locales/es.json` y `en.json` (las
  mismas claves en los dos, lo comprueba un test) y se usan con `t()` de `lib/i18n.ts`, nunca
  escritos en el código. Documentación en español; código, nombres y comentarios en inglés.
- Comentarios que explican el porqué, no el qué; sin comentarios de cambios («ahora…»).
- Funciones flecha con exports con nombre. Un `.tsx` de componentes solo exporta componentes.
- Nombres de fichero: módulos en camelCase (`mediaArchive.ts`), componentes en PascalCase
  (`FeedPost.tsx`) y los programas de `scripts/` en kebab-case, como las órdenes que son
  (`nats-setup.ts`); lo comprueba `bun run names` (en `check`).
- Pestañas y filtros de una vista en la URL (`useTab`, `useUpdateParams`); cada página enseña sus rutas con `JsonLinks`.
  Las pestañas de una vista van con `components/Tabs.tsx`, que se quedan fijas arriba al hacer scroll
  (salvo `sticky={false}`, p. ej. dentro de un diálogo o de una caja con su propio scroll).
- Avisos y confirmaciones con `components/Dialog.tsx` (`Dialog`, `ConfirmDialog`), nunca con
  `window.alert`/`confirm`/`prompt`.
- **Calidad** (README, «Calidad»): TypeScript estricto y el lint de `.oxlintrc.json` sin avisos.
  No desactives una regla ni añadas un fichero a la línea base (las listas de ficheros al final de
  `.oxlintrc.json`, hoy vacía: todo el código cumple todas las reglas): esa lista solo encoge
  (`bun run lint:baseline`). Si una regla no encaja, se
  cambia en la configuración para todos, con su motivo. Las capas de la web las comprueba el lint
  (`no-restricted-imports`). Configuración solo en el `src/config.ts` de cada app o librería
  (`readConfig`; nunca `process.env` suelto), logs solo con `log` de `@social-apis/runtime` (nunca
  `console` en un servicio), errores como texto con `errorMessage`, y cuerpos de petición con
  `readBody`/`readJson` comprobando cada campo (nunca `as` sobre lo que llega de fuera). Sin casts
  (`as`, `!`): se comprueba de verdad (`isOneOf`, `keysOf`, `entriesOf` y `required` de
  `@social-apis/core`, `instanceof`, guardas de tipo). Las únicas excepciones llevan su
  `oxlint-disable-next-line … -- motivo` y viven en un solo sitio: lo que responde una red
  (`rawData`/`rawJson`/`rawJsonOrNull` de core: `map.ts` no se fía de nada), las filas de una
  consulta SQL a mano (`rowsAs` de `packages/db`), la respuesta de la propia API en la web
  (`ownAnswer`, y `source` de `lib/sources.ts`), la caché (`createCache`) y la conexión con que
  se migra cada base. Lo que contesta cada acción del bus va tipado en
  `packages/contracts` (`LoginResults`, `UsersResults`…) y se comprueba al llegar. Ojo con
  lo que el lint corrige solo: una conversión o comparación que «sobra» según los tipos puede
  proteger de lo que de verdad llega de una red o de la base.
- **Tests**: siempre en una carpeta `tests/` al lado de `src/`, con su misma estructura, y un
  fichero por fichero de código: los de `src/<ruta>/<fichero>.ts` van en
  `tests/<ruta>/<fichero>.test.ts` (y los que necesitan una base, un NATS o un Garage de
  pruebas, en `<fichero>.integration.test.ts`). Así se ve qué fichero no tiene tests. Nunca un
  test dentro de `src/` ni un test con nombre de tema (`x.test.ts`, `misc.test.ts`): si prueba
  varios ficheros, se parte. Las plantillas de los generadores siguen la misma regla. Lo que no
  es código (los textos de `src/locales/*.json`) se prueba en el test de su carpeta
  (`tests/locales/locales.test.ts`). Un fichero nuevo no entra sin su test: `bun run tests:check`
  (en `check`) falla si falta, salvo que no tenga nada que se ejecute (solo tipos, datos o
  reexportaciones); los que no lo tenían están en `scripts/untested.json`, que solo encoge
  (`--update`). La cobertura de `bun run test:integration` no baja del mínimo de `scripts/coverage.json`:
  súbelo cuando añadas tests, nunca lo bajes. Los componentes de la web se prueban con Testing
  Library sobre happy-dom (`apps/web/tests/dom.ts`: `withDom`, y `within(document.body)` en vez de
  `screen`).
- Commits en español, una línea de resumen y cuerpo con el porqué.

## Límites que hay que respetar

- **Nada de navegadores.** La app no abre Chrome, Chromium, Playwright, Puppeteer ni ningún
  navegador automatizado o sin pantalla, ni delega en otro proceso que lo haga: no es una
  solución válida para nada (leer datos, firmar peticiones, iniciar sesión, comprobar cuentas).
  Todo se hace con peticiones HTTP directas a los endpoints de cada red, como las que hace su
  web, con o sin la sesión de la cuenta. Si un dato solo se consigue con un navegador (firmas
  que no se pueden reproducir, por ejemplo), se deja sin hacer y se documenta en el README de
  la red.
- **Login** (servicio `auth`, `apps/auth`, con su propia base): sin sesión, la API solo responde
  `/api/health` y `/api/auth/…`. Quién es cada petición lo decide solo `currentUser`
  (`apps/api/src/auth.ts`), a partir de la cookie `HttpOnly` de la sesión; la web nunca ve un
  token. Contraseñas con Argon2id, segundo factor (TOTP) obligatorio para administradores, con
  el secreto cifrado y la clave fuera de la base. Nada de contraseñas, códigos ni tokens en logs,
  respuestas (salvo el token nuevo, una vez, en la cookie), auditoría ni URLs que lleguen al
  servidor. Las contraseñas se eligen solo con un enlace de un administrador o, para el primero,
  con `apps/auth/src/reset.ts` en el servidor; no hay registro abierto. Se sigue comprobando que
  las peticiones que cambian algo vengan de la propia web (`Origin`), salvo las de la extensión
  (`/api/accounts/:red/session`, con la cookie de la app o el token `ext_…` de emparejarla, que
  solo abre esa ruta y la lista de cuentas, y `/api/auth/pair/use`). Lo peligroso pasa por
  `reauthGuard` (lista `DANGEROUS` en `apps/api/src/auth.ts`): una ruta nueva que borre datos o
  cambie permisos va ahí. Cabeceras de seguridad (CSP sin scripts en línea ni `eval`) en
  `apps/api/src/headers.ts`: nada de scripts externos ni `fetch` a otros orígenes desde la web.
- **Roles y permisos:** los permisos se nombran solo en `packages/core/src/permissions.ts`; qué
  permiso necesita cada ruta de la API, solo en la tabla de `apps/api/src/access.ts` (un test
  falla si una ruta de administración, estadísticas, recolección o archivo no tiene regla). Una
  ruta o página nueva que no sea de todos lleva su regla ahí y su `may()` en la web
  (`lib/access.ts`). El rol `admin` tiene siempre todo y no se puede cambiar.
- Cuentas de las redes: el usuario inicia sesión él mismo en su navegador y envía la sesión
  (sus cookies) con la extensión o pegándola. Cada usuario de la app tiene las suyas: se
  guardan en `DATA_DIR/users/<id>/session-<red>.json` (permisos 600), que solo lee el servicio
  de esa red; de quién es la petición lo decide la pasarela y va en el token firmado por `auth`
  que la pasarela pide para ese servicio (un servicio de red no atiende nada sin un token válido;
  nunca se fía de lo que mande el cliente). Nunca se guardan contraseñas de las
  redes, nunca se registran en el log cookies ni sesiones, nunca van a la base de datos y
  nunca salen por la API.
- Nada de resolver captchas automáticamente, saltarse verificaciones o 2FA, falsear la
  identidad del cliente ni rotar cuentas, IPs o identidades.
- Los datos de `DATA_DIR` (sesiones de las cuentas) no se copian ni se suben.

## Despliegue

Cada red es un servicio (`packages/<red>/src/server.ts`) y `apps/api` es la pasarela (web +
reenvío a `<RED>_SERVICE_URL` o `NETWORK_SERVICE_URL`; sin ellas monta la red dentro).
Producción con `docker-compose.yml` (un contenedor por servicio, pasarela en el 3010): es la única instancia
que queda en marcha (no hay otra en el host). Tras un cambio:

```sh
docker compose up -d --build            # o solo el servicio que cambió: docker compose up -d --build x
curl localhost:3010/api/health          # dice el estado de cada servicio
```
