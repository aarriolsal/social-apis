# Social APIs

APIs no oficiales de redes sociales y un frontend para explorar sus datos.

<small>Para fines educativos.</small>

Documentación: [arquitectura](docs/ARCHITECTURE.md) · [decisiones (ADR)](docs/adr/README.md) · [frontend](docs/FRONTEND.md) ·
[añadir una red](docs/ADDING_A_NETWORK.md) · [propuesta de mensajería](docs/PROPUESTA_MENSAJERIA.md) ·
[propuesta de búsqueda en Telegram](docs/PROPUESTA_BUSQUEDA_TELEGRAM.md) ·
[propuesta de base de datos](docs/PROPUESTA_BASE_DE_DATOS.md) ·
[propuesta de login y servicios](docs/PROPUESTA_LOGIN_Y_SERVICIOS.md) ·
README de cada paquete (endpoints y límites).

## Usuarios, perfil y administración

- **Perfil** (cada usuario): lo que sigue, su historial, sus cuentas de las redes (cada usuario
  tiene las suyas) y sus ajustes: tema (claro, oscuro o del sistema), idioma, menú, vídeos y
  privacidad (pausar el historial, exportar sus datos, borrar el historial o dejar de seguir todo).
- **Roles y permisos:** cada usuario tiene un rol que dice a qué redes y páginas tiene acceso y
  qué partes de la administración puede usar. «Administrador» lo puede todo; «Usuario» y los que
  se creen, lo que se elija (Administración → Roles). El servidor lo comprueba en cada petición.
- **Administración** (según el rol, al pie del menú): resumen de servicios y datos,
  redes y endpoints que se pueden desactivar, la recolección, la base de datos (vaciar tablas,
  borrar contenido o todo, siempre con copia previa, y las copias de seguridad), los usuarios
  (crear, cambiar su rol, desactivar o borrar, y ver y gestionar todo lo suyo, cuentas
  incluidas), los roles y la auditoría de todo lo que se cambia ahí.
- Para entrar hace falta usuario y contraseña, y un segundo factor (una aplicación de
  autenticación) para los administradores. Las contraseñas las elige cada uno con un enlace que
  le da un administrador. Restaurar una copia desde la web no está hecho.

## Estructura

```
apps/
  api/        Servidor Hono (Bun). Monta cada red bajo /api/<red> y, en producción, sirve el frontend.
  web/        Frontend Vite + React. Cada red en src/networks/<red>, el resto se construye a partir de ellas.
  watchdog/   El vigilante: escucha el latido de cada servicio por el bus y dice cómo está cada uno.
  backup/     Las copias de la base: pg_dump cifrado con age, guardado en Garage y comprobado.
packages/
  accounts/   Cuentas: la sesión que envía la extensión (o se pega), su comprobación y sus rutas.
  contracts/  Lo que los servicios se dicen por el bus: temas, formato de cada mensaje y quién puede qué.
  service-kit/ Lo que hace todo servicio: conectarse al bus con su credencial, latir y apagarse limpio.
  storage/    Ficheros pesados en Garage (S3): subida comprobada, y qué puede cada servicio en cada cubo.
  core/       Tipos y utilidades comunes (catálogo de endpoints, códigos de posts) y core/server (API, errores, servicios).
  db/         Base de datos PostgreSQL (Drizzle): usuarios, seguidos e historial, con sus migraciones.
  networks/   La lista de redes del servidor (NETWORK_APIS) y el test que comprueba que cada una está en todos los sitios.
  instagram/  Cliente de Instagram: lectura de páginas, mapeos, tipos y sus rutas Hono.
  x/          Cliente de X (Twitter): token de invitado, GraphQL, mapeos, tipos y sus rutas Hono.
  threads/    Cliente de Threads: consultas, mapeos, tipos y sus rutas Hono.
  tiktok/     Cliente de TikTok: páginas, los JSON que responden sin firmas, mapeos y sus rutas Hono.
  telegram/   Cliente de Telegram: páginas públicas de t.me (fichas, canales, mensajes y comentarios).
scripts/      Servicios en local (services.ts) y los generadores de redes (new-network.ts) y de servicios (new-service.ts), con sus plantillas.
docs/         Arquitectura, frontend y cómo añadir una red.
```

## Desarrollo

Necesita [Bun](https://bun.sh).

```sh
bun install
bun run dev        # API en http://localhost:3001 y web en http://localhost:5173
```

La web reenvía `/api` a la API (ver `apps/web/vite.config.ts`). Otros scripts:

| Script                                | Qué hace                                                               |
| ------------------------------------- | ---------------------------------------------------------------------- |
| `bun run dev:api` / `bun run dev:web` | Arranca solo una de las dos partes                                     |
| `bun run typecheck`                   | Comprueba los tipos de todos los paquetes                              |
| `bun test`                            | Tests de los paquetes                                                  |
| `bun run lint`                        | Lint de todo el repo (oxlint, con tipos; ver «Calidad»)                |
| `bun run check`                       | Todo lo que comprueba la CI: formato, lint, tipos, tests y build       |
| `bun run test:integration`            | Todos los tests, con PostgreSQL, NATS y Garage de prueba en Docker     |
| `bun run build`                       | Compila la web en `apps/web/dist`                                      |
| `bun run start`                       | Arranca la API, que sirve también la web compilada                     |
| `bun run nats:setup`                  | Credenciales del bus para cada servicio (ver «Bus»)                    |
| `bun run garage:setup`                | Garage: su nodo, cubos y claves (ver «Copias de seguridad»)            |
| `bun run auth:setup`                  | La clave que cifra los segundos factores (ver «Acceso y cuentas»)      |
| `bun run db:setup`                    | Una base y un usuario de PostgreSQL por servicio (ver «Base de datos») |
| `bun run new-service <nombre>`        | Un servicio de la app con sus rutas en `/api/<nombre>` (ver abajo)     |

Variables de entorno de la API: `PORT` (3001 por defecto), `DEBUG=1` para ver las consultas a cada red y `WEB_DIST` para cambiar la carpeta de la web compilada. Todas, y los logs, en [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) («Variables de entorno», «Logs»).

## Servicios

Cada red es un **servicio independiente** (`packages/<red>/src/server.ts`): su propio proceso y
puerto, con su API y su cuenta (solo él lee la sesión de esa cuenta). Delante va una **pasarela**
(`apps/api`) que sirve la web y reenvía `/api/<red>` al servicio de cada red. Si un servicio cae,
sus rutas responden 503 y el resto sigue funcionando; `GET /api/health` dice cuál está caído.

| Cómo                             | Qué arranca                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `bun run start`                  | Todo en un proceso (la pasarela monta todas las redes dentro). Para desarrollo y la instancia del host |
| `bun run start:services`         | Un proceso por red (en el puerto de su `defineApi`) y la pasarela (`PORT`, 3001) apuntando a ellos     |
| `bun run --cwd packages/x start` | Solo el servicio de X (o el de cualquier red), en su puerto                                            |
| `docker compose up -d --build`   | Producción: un contenedor por servicio y la pasarela en el 3010                                        |

La pasarela decide red a red: con `<RED>_SERVICE_URL` (p. ej. `X_SERVICE_URL=http://x:3000`), o
con `NETWORK_SERVICE_URL` para todas (`http://{id}:3000` en Docker), reenvía a ese servicio; sin
ellas, monta la red en su propio proceso. Ver
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### Bus

En Docker los servicios se comunican también por un bus de mensajes (NATS): cada uno late cada
10 s y el **vigilante** (`apps/watchdog`) lo cuenta en Administración → Resumen (en marcha, con
fallos, con retraso, caído o detenido, y la actividad reciente). Cada servicio entra con su
propia credencial y solo puede publicar y escuchar lo suyo. Una vez, y después de añadir un
servicio:

```sh
bun run nats:setup                   # credenciales en ~/.local/share/social-apis/nats y nats.conf
docker compose kill -s HUP nats      # si NATS ya está en marcha: recarga sin cortar a nadie
```

Los tests de integración del bus van contra un NATS de pruebas aparte: `bun run test:integration`
(ver «Calidad»).

## Base de datos

PostgreSQL 18 (servicio `db` de `docker-compose.yml`) guarda lo que cada usuario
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
- **Migraciones:** se aplican solas al arrancar la pasarela (y las del servicio de usuarios, al
  arrancar él).
- **Una base por servicio:** los usuarios y los roles están en la del servicio `users`
  (`social_apis_users`, con su propio usuario de PostgreSQL, que no puede entrar en la principal).
  `bun run db:setup` crea las bases y usuarios de los servicios (y sus `_test`) con su contraseña
  en `~/.local/share/social-apis/db/<servicio>-password` (600; nunca se imprime). Sus tests:

  ```sh
  TEST_USERS_DATABASE_URL=postgres://social_apis_users@127.0.0.1:5432/social_apis_users_test \
    TEST_USERS_DATABASE_PASSWORD_FILE=~/.local/share/social-apis/db/users-password bun test apps/users
  ```

  Los usuarios que había en la base principal se trajeron una vez con
  `apps/users/src/import.ts` (conserva los ids); las tablas de antes quedan como `legacy_users`
  y `legacy_roles`.

- **Copias:** ver «Copias de seguridad», más abajo.
- **Del navegador a la base:** la primera vez que la web encuentra la base, importa lo que ese
  navegador tenía guardado (y lo deja ahí como copia).
- **Archivo:** cada servicio guarda lo que devuelve (perfiles y publicaciones de las cinco
  redes). Se busca con `/api/content/search` (palabras, `"frase"`, `or`, `-sin`, `#hashtag`,
  varios hashtags con `hashtag=a,b` y `hashtag_mode=any|all`, filtros de red, autor, fechas (publicado: `from`/`to`; visto por última
  vez: `seen_from`) y multimedia; `sort=date|relevance|popular`, este último con lo más visto primero), `/api/content/profiles`, `/api/content/hashtags` y
  `/api/content/profiles/<red>/<usuario>` (evolución). Lo que nadie ve en
  `CONTENT_RETENTION_DAYS` días (365) se borra cada día, salvo lo de perfiles seguidos.
- **Trabajos en segundo plano** (la pasarela con `JOBS_WORKER=1`, la de Docker): refrescan
  solos lo que se sigue (cada `FOLLOW_REFRESH_MINUTES`, 120) y los canales del **índice de
  Telegram** (cada `INDEX_REFRESH_MINUTES`, 180), con su historia. El índice se empieza
  añadiendo canales en **Recolección → Índice** y crece con los canales que mencionan
  (con al menos `TELEGRAM_INDEX_MIN_SUBSCRIBERS` suscriptores, 1000, hasta `TELEGRAM_INDEX_MAX`,
  500). Lo que traen se guarda en el Archivo y «Siguiendo» lo enseña al momento. De TikTok solo se
  refresca el perfil.
- **Recolección** (`/recoleccion`): resumen (publicaciones por día, por red, lo siguiente y los
  errores), recolecciones **programadas** (tendencias de X por país o idioma, populares de
  TikTok por categoría, búsquedas de Threads y perfiles, hashtags, lugares o comunidades sin
  seguirlos; cada 1-24 h, con pausar, ejecutar ya y quitar), lo **seguido**, el **índice** de
  Telegram, la **actividad** (cada ejecución: qué trajo, cuánto tardó o por qué falló) y los
  **ajustes** (intervalos, tamaño del índice, ritmo) y una pausa general, que cambia quien tenga
  ese permiso (Administración → Recolección). Lo traído queda
  marcado con su origen: el Archivo lo filtra («Origen: Tendencias», `origin=trend`).
- **Usuarios:** cada uno entra con su `@usuario` y su contraseña (ver «Acceso y cuentas»), y los
  permisos de su rol se aplican a cada petición. Son del servicio `users`; al borrar uno, la pasarela recibe
  el evento y borra sus seguidos, su historial y sus cuentas (aunque estuviera parada: lo recibe
  al volver).

## Copias de seguridad

El servicio `backup` (`apps/backup`) hace una copia de la base al día (se guardan las 14 últimas),
las que se piden desde Administración → Base de datos y una antes de cada borrado (las 20
últimas de esas). Cada una es un `pg_dump` **cifrado con [age](https://age-encryption.org)**
al momento (nunca está sin cifrar en disco) y se guarda en **Garage**, un almacén compatible con
S3 que solo es accesible dentro de Docker; tras subirla se lee de vuelta y se compara su
SHA-256. En el servidor solo está la clave **pública**: nadie que entre en él o en Garage puede
leer una copia.

- **La clave privada** (la que descifra) va fuera del servidor: en un gestor de contraseñas o
  un USB. Sin ella no se puede restaurar ninguna copia.
- **Restaurar** una copia descargada desde el panel (en una máquina con `age` y `pg_restore`):

  ```sh
  age --decrypt -i clave.txt copia.dump.age > copia.dump
  docker compose exec -T db pg_restore -U social_apis -d social_apis --clean < copia.dump
  ```

- **Puesta en marcha** (una vez):

  ```sh
  bun run garage:setup                 # su secreto
  docker compose up -d garage
  bun run garage:setup                 # su nodo, el cubo y una clave por servicio
  # el par de claves de age: la privada en ~/social-apis-backup-key.txt (llévatela del servidor)
  # y la pública, la que usa el servicio, en ~/.local/share/social-apis/backup/recipient.txt
  docker compose build backup
  mkdir -p ~/.local/share/social-apis/backup
  docker run --rm -u "$(id -u):$(id -g)" -v "$HOME:/h" social-apis-backup sh -c 'umask 077 &&
    age-keygen -o /h/social-apis-backup-key.txt 2>/dev/null &&
    age-keygen -y /h/social-apis-backup-key.txt > /h/.local/share/social-apis/backup/recipient.txt'
  docker compose up -d --build
  ```

- **Permisos:** la clave de Garage del servicio `backup` lee y escribe las copias; la de la
  pasarela solo las lee (para listarlas y descargarlas). Hacer o borrar una copia se le pide al
  servicio `backup` por el bus.
- **Fotos y vídeos del archivo** (cubo `media`, **desactivado** al empezar): en Administración →
  Base de datos se activa, se eligen las redes, si también los vídeos y el espacio (5 GB y 20 MB
  por fichero por defecto). La recolección (`JOBS_WORKER=1`) guarda entonces una copia de las
  fotos y portadas de lo archivado, las más recientes primero y sin ir más rápido que su ritmo
  por red; al llenarse, se borran las más antiguas. La web enseña la copia cuando el enlace de la
  red deja de funcionar. Solo se copia lo que aún funciona: lo que caducó antes de activarlo no
  se puede recuperar. Tras actualizar, `bun run garage:setup` crea el cubo y el permiso.
- **Un solo disco:** si se pierde, se pierden las copias con él. El siguiente paso sería una
  réplica fuera (otro Garage o un S3 externo); como van cifradas, es seguro.
- Tests de integración contra un Garage de pruebas: `bun run test:integration` (ver «Calidad»).

## Calidad

- **TypeScript estricto** en todos los paquetes (`strict`, sin variables ni parámetros sin usar).
- **Lint** (`bun run lint`, oxlint con información de tipos, configurado en `.oxlintrc.json`):
  promesas que nadie espera, `===`, ciclos de imports, `any`, tamaño y complejidad de ficheros y
  funciones, `console` fuera de los scripts y los programas que se ejecutan a mano, `!`, `as`
  inseguros… y las capas de la web (`app → pages → networks → components, lib`; una red no
  importa de otra).
- **En el borde, nada se da por bueno:** la configuración se lee y comprueba al arrancar
  (`readConfig`, en el `src/config.ts` de cada app), el cuerpo de una petición se lee con
  `readBody`/`readJson` (`@social-apis/core/server`) y cada campo se comprueba antes de usarlo,
  y los logs son estructurados, con el id de la petición y los secretos ocultos
  ([`packages/runtime`](packages/runtime/README.md)).
- **Línea base:** vacía. Las reglas que llegaron con código que ya las incumplía lo excusaban
  solo en los ficheros que lo hacían, nombrados uno a uno al final de `.oxlintrc.json`; hoy todo
  el código las cumple y no queda ninguno. Si una regla nueva lo necesitara, esa lista solo
  encoge: `bun run lint:baseline` quita los que ya cumplen y la CI falla si alguno sigue en ella
  (`--check`). Nunca se añade un fichero.
- **Nombres de fichero:** módulos en camelCase, componentes en PascalCase y los programas de
  `scripts/` en kebab-case (`bun run names`, en `check`).
- **Tests:** cada fichero de código tiene el suyo (`bun run tests:check`; los que aún no, en
  `scripts/untested.json`, una lista que solo encoge) y la cobertura de todos los tests no baja
  del mínimo de `scripts/coverage.json` (hoy 68 % de funciones y 79 % de líneas), que solo sube. Los
  componentes de la web, con Testing Library sobre happy-dom.
- **Tests de integración:** `bun run test:integration` levanta PostgreSQL, NATS y Garage de
  prueba en contenedores (puertos 5433, 4223 y 3910), con credenciales nuevas en una carpeta
  temporal que nunca se imprime, pasa todos los tests y lo borra todo; falla si alguno se salta.
- **Hooks de git** (lefthook, se instalan con `bun install`): formato y lint de lo que se
  commitea; tipos y tests antes de un push.
- **CI** (`.github/workflows/ci.yml`), en cada push a `main` y cada pull request: lo de
  `bun run check`, `bun run test:integration` y la construcción de las imágenes Docker.

## Producción

```sh
docker compose up -d --build          # todo
docker compose up -d --build tiktok   # solo un servicio, sin tocar los demás
docker compose ps                     # estado de cada servicio (con su healthcheck)
docker compose logs -f x
```

La app no usa navegadores: todo son peticiones HTTP a las redes. El volumen `social-apis-data`
(`/data`) guarda las cuentas y sus sesiones, compartido por los servicios (cada uno escribe solo
lo de su red); la app corre como el usuario `bun`
(si el volumen viene de una versión anterior, que era root:
`docker run --rm -u root -v social-apis-data:/data --entrypoint chown social-apis -R bun:bun /data`).

## Redes

| Red         | Paquete                                              | Rutas                | Estado                                                                                                            |
| ----------- | ---------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Threads     | [`packages/threads`](packages/threads/README.md)     | `/api/threads/...`   | Disponible                                                                                                        |
| Instagram   | [`packages/instagram`](packages/instagram/README.md) | `/api/instagram/...` | Disponible                                                                                                        |
| X / Twitter | [`packages/x`](packages/x/README.md)                 | `/api/x/...`         | Disponible (sin sesión: perfiles, posts, artículos, comunidades, tendencias, directos, Spaces y deportes)         |
| TikTok      | [`packages/tiktok`](packages/tiktok/README.md)       | `/api/tiktok/...`    | Disponible (sin sesión: perfiles, vídeos, comentarios, explorar y directos; búsqueda con cuenta)                  |
| Telegram    | [`packages/telegram`](packages/telegram/README.md)   | `/api/telegram/...`  | Disponible (sin cuenta: canales públicos con mensajes, búsqueda y comentarios; fichas de grupos, personas y bots) |

### Añadir una red

`bun run new-network <id>` crea un paquete `packages/<red>` (cliente y rutas) y una carpeta
`apps/web/src/networks/<red>` (páginas y su definición) que ya compilan y salen en la app, y la
registra en todos los sitios; luego solo quedan sus peticiones reales. Menú, rutas, buscadores,
búsqueda general, «Siguiendo», tendencias, directos, cuentas, Recolección y explorador salen
solos de la definición. Paso a paso en [docs/ADDING_A_NETWORK.md](docs/ADDING_A_NETWORK.md).

### Añadir un servicio

`bun run new-service <nombre> [--permission archive.view] [--port 3201]` crea `apps/<nombre>`
(sus rutas en `src/routes.ts`, con su test), lo añade a la lista de servicios
(`APP_SERVICES`) y a `docker-compose.yml` con su propia credencial del bus. Luego:

```sh
bun install
bun run nats:setup && docker compose kill -s HUP nats
docker compose up -d --build <nombre>
```

y sus rutas responden en `/api/<nombre>/…`: la pasarela lo encuentra por su latido, sin
tocarla, y solo se lo deja usar a quien tenga el permiso que dice. Detalles en
`docs/ARCHITECTURE.md`, «Servicios de la app».

## Acceso y cuentas

- **Iniciar sesión.** Sin sesión solo se ve la página de entrada. Los administradores necesitan
  además un segundo factor (TOTP), que configuran la primera vez que entran. Detalles en
  `docs/ARCHITECTURE.md`, «Iniciar sesión».
  - **El primer administrador:** `bun run auth:setup` (la clave que cifra los segundos factores,
    una vez) y, con todo en marcha, `docker compose exec auth bun run apps/auth/src/reset.ts
admin`. Esto imprime un enlace de un solo uso (24 h) para elegir la contraseña de `@admin`.
    Al entrar se configura el segundo factor y se guardan los 10 códigos de recuperación.
  - **Más usuarios:** Administración → Usuarios → el usuario → Acceso → «Enlace para elegirla»,
    que se le pasa por un canal de confianza. Si alguien pierde el móvil, «Quitar segundo
    factor».
  - **Un administrador que se quedó fuera** (sin móvil ni códigos): en el servidor,
    `docker compose exec auth bun run apps/auth/src/reset.ts <usuario> --remove-totp`.
  - **Cada uno**, en Perfil → Ajustes: puede activar (o quitar) su segundo factor, ver dónde ha
    entrado y cerrar esas sesiones, y emparejar la extensión de otro navegador con un código.
  - Lo peligroso (borrar datos o copias, roles, borrar usuarios…) pide antes la contraseña (y el
    código), que vale 10 minutos.
  - La cookie de sesión es `Secure`: funciona en `http://localhost`, pero desde otra máquina
    hace falta HTTPS (un proxy delante del 3010). No la publiques en Internet sin él.
- **Cuentas de las redes** (en «Perfil»): inicias sesión en tu navegador y la extensión envía la
  sesión (o la pegas); en un navegador donde no has entrado en la app, emparéjala con un código. Ver [`packages/accounts`](packages/accounts/README.md).
- `DATA_DIR` (por defecto `~/.local/share/social-apis`) guarda las cuentas y sus sesiones. No
  lo copies ni lo subas a ningún sitio.
