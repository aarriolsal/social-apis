# Propuesta: base de datos para toda la aplicación (PostgreSQL)

Estado: **fases 1, 2 y 3 hechas** (23-12-2026): ver `packages/db` y la sección «Base de datos» del README.
En la fase 2 no se guardan comentarios (son de personas); sí perfiles, publicaciones, hashtags,
menciones, enlaces y cifras.
Cambio respecto a lo propuesto: los datos de las cuentas conectadas **no** van a la base; siguen
junto a su perfil de Chrome (`DATA_DIR`), porque describen un perfil concreto de cada instancia
(el host y Docker tienen los suyos) y con varios usuarios harán falta perfiles por usuario
(fase 4). Las búsquedas guardadas son seguidos de tipo «búsqueda» (tabla `follows`).

## Resumen

**Complejidad: media.** La app ya tiene dos puntos por los que pasa todo, y ahí es donde se
conectaría la base de datos:

- En el servidor, **`defineApi`** (`@social-apis/core/server`): cada respuesta de cada red pasa
  por `load` → `map`. Guardar lo mapeado es un paso más en un solo sitio, no cinco.
- En la web, **`lib/library.ts`**: seguidos e historial están detrás de unos pocos hooks
  (`useFollowing`, `useAllLibrary`, `recordVisit`…). Si se cambia `localStorage` por la API, el
  resto de la web no se entera.

Se haría por fases, y cada una funciona por sí sola:

| Fase | Qué                                                                                                                                                                                                   | Esfuerzo     |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| 1    | Postgres, paquete `packages/db`, usuarios (uno por defecto), seguidos, historial y búsquedas guardadas en la base; la web deja `localStorage` (con importación de lo que ya hay); copias de seguridad | Medio        |
| 2    | Guardar el contenido de las redes al pasar: perfiles, publicaciones, hashtags, menciones, enlaces y la evolución de sus cifras; búsqueda en todo lo guardado                                          | Medio        |
| 3    | Trabajos en segundo plano: índice de canales de Telegram, refresco de lo seguido («Para ti» desde la base) e históricos                                                                               | Medio-grande |
| 4    | Cuando haga falta: login de verdad, roles y aislamiento entre usuarios                                                                                                                                | Medio        |

## Por qué PostgreSQL (y no SQLite)

- **Hay dos instancias de la app** (la del host, en el 3001, y la de Docker, en el 3010) que
  tienen que ver los mismos datos. Eso pide una base de datos servidor; SQLite es un fichero de
  una sola instancia.
- Búsqueda de texto completo (`tsvector` + GIN), búsqueda aproximada de nombres (`pg_trgm`) y
  sin acentos (`unaccent`), JSON indexable (`jsonb`), particionado por fechas para tablas
  grandes y seguridad por filas para cuando haya usuarios de verdad. Todo eso viene en la
  imagen oficial, sin servicios extra.
- Sirve también de **cola de trabajos** (`SELECT … FOR UPDATE SKIP LOCKED`): no hace falta Redis
  ni RabbitMQ.

## Cómo se montaría

**Servicio:**

- Contenedor propio `social-apis-db` con PostgreSQL 18 y volumen `social-apis-pg`.
- Escucha solo en `127.0.0.1:5432` (para la instancia del host) y en la red interna de Docker
  (para el contenedor de la app). Nunca hacia fuera.
- Se separa del PostGIS de otro proyecto que ya corre en esta máquina, que no se toca.
- La app y la base pasan a un `docker-compose.yml` en lugar del `docker run` a mano. La
  instancia del host lee la misma `DATABASE_URL`.
- Copia diaria con `pg_dump` (temporizador de systemd o un servicio del compose), guardando las
  de los últimos días.

**Código:**

- **Paquete nuevo `packages/db`:** el esquema en TypeScript con **Drizzle ORM** (tipado, y con
  driver para el cliente Postgres que trae Bun), **migraciones versionadas** (`drizzle-kit`),
  que se aplican solas al arrancar, y funciones de acceso por tema (`library`, `content`,
  `jobs`…).
- Las redes no hablan con la base directamente. Cada paquete añade a su `api.ts` un
  **`store`** que convierte lo mapeado en registros comunes (perfil, publicación, hashtag…), y
  `defineApi` lo guarda después de responder, en segundo plano. Así una red nueva solo tiene que
  decir _qué_ se guarda.
- La web habla con endpoints nuevos (`/api/me`, `/api/library/…`, `/api/search`…), nunca con
  la base.

## Modelo de datos

### Usuarios (preparado para varios, sin login todavía)

| Tabla           | Contenido                                                                                     |
| --------------- | --------------------------------------------------------------------------------------------- |
| `users`         | id (uuid), nombre, fecha de alta; más adelante email, hash de contraseña o proveedor de login |
| `user_settings` | preferencias (idioma de tendencias, menú plegado…)                                            |

- Hoy existe **un usuario por defecto**: un middleware pone `context.user` a ese usuario en
  cada petición. Con login, ese middleware leerá la sesión, **sin cambiar ninguna tabla**.
- Todo lo personal lleva `user_id`. El contenido de las redes es común (un perfil de X es el
  mismo para todos).
- **Ojo:** sin login, varios «usuarios» son solo perfiles que se eligen, no privacidad.
  Cualquiera que llegue al puerto podría cambiar de usuario. El aislamiento real llega con la
  fase 4.

### Lo personal (fase 1)

| Tabla                | Contenido                                                                                                                                                      |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `follows`            | Lo seguido: `user_id`, red, tipo (perfil, tag, lugar, comunidad, búsqueda…), clave, etiqueta, imagen, ruta, fecha. Único por (usuario, red, tipo, clave)       |
| `visits`             | Historial: lo mismo más la fecha de cada visita (para «Historial» por días)                                                                                    |
| `saved_searches`     | Búsquedas guardadas, con su red o «todas»                                                                                                                      |
| `connected_accounts` | Metadatos de las cuentas conectadas (red, @nombre, estado, fechas). **Las cookies siguen solo en los perfiles de Chrome, cifradas en disco**: nunca en la base |

### El contenido de las redes (fase 2)

| Tabla                       | Contenido                                                                                                                                                                                            |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles`                  | Perfiles, canales, comunidades y lugares de cualquier red: red, id externo, @nombre, nombre, bio, avatar, cifras actuales, `raw jsonb`, visto por primera y última vez                               |
| `posts`                     | Publicaciones, vídeos y mensajes: red, id externo, autor, texto, fecha, multimedia (`jsonb`), cifras actuales, url, respuesta o cita de otro, `raw jsonb`, y una columna `tsvector` para la búsqueda |
| `hashtags`, `post_hashtags` | Hashtags normalizados (sin `#`, minúsculas, sin acentos) y en qué publicaciones salen                                                                                                                |
| `mentions`, `links`         | A quién menciona cada publicación y qué enlaces lleva (dominios, enlaces entre redes)                                                                                                                |
| `comments`                  | Comentarios, si se decide guardarlos (son de personas: ver «Datos personales»)                                                                                                                       |
| `metric_snapshots`          | Cifras a lo largo del tiempo (seguidores, visualizaciones, me gusta) para ver la evolución de un perfil o una publicación                                                                            |
| `crawl_targets`, `jobs`     | Qué leer y cuándo (fase 3), y la cola de trabajos                                                                                                                                                    |

Con eso se puede:

- buscar en todo lo guardado de todas las redes a la vez, con frases, exclusiones y filtros
  (red, fecha, autor, hashtag, con foto o vídeo);
- ver la página de un hashtag con lo de todas las redes;
- ver la evolución de un perfil;
- mostrar «Para ti» al momento, sin esperar a las redes;
- tener un historial que no se pierde al borrar el navegador.

`posts` se puede particionar por meses cuando crezca, sin cambiar el código.

## Fase 3: trabajos en segundo plano

Un proceso trabajador dentro del servidor coge trabajos de la tabla `jobs`:

- El **índice de Telegram** de [PROPUESTA_BUSQUEDA_TELEGRAM.md](PROPUESTA_BUSQUEDA_TELEGRAM.md),
  opción B, con sus tablas dentro de este mismo esquema.
- El **refresco de lo seguido**, para que «Para ti» salga de la base.
- Las **instantáneas de cifras** de lo seguido.

Con el ritmo de cada red (TikTok y X limitan mucho), sin rotar IPs ni cuentas.

## Datos personales y conservación

Guardar contenido de terceros de forma duradera tiene obligaciones (RGPD):

- **Solo contenido público.** Nunca mensajes privados ni cookies o sesiones en la base.
- **Conservación:** por ejemplo, borrar publicaciones de más de N meses que no estén seguidas
  ni guardadas, y los comentarios antes que el resto. Configurable.
- Poder **borrar todo lo de un perfil** si lo pide, y vaciar la base desde la app.
- Las copias de seguridad, cifradas y con la misma retención.

## Riesgos y cómo se evitan

| Riesgo                                 | Cómo se evita                                                                                                            |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| La base cae y la app deja de funcionar | La lectura de las redes sigue funcionando sin base: guardar se hace en segundo plano y, si falla, se registra y se sigue |
| Perder lo seguido al migrar            | Importación desde `localStorage` en la primera carga, sin borrar el original hasta confirmarla                           |
| Crecimiento sin control                | Retención configurable, particionado y una página de estado (tamaño, filas)                                              |
| Cambios de esquema                     | Migraciones versionadas en el repositorio, probadas en los tests contra un Postgres de prueba                            |

## Recomendación

Hacer la **fase 1** primero. Ya da lo que pides (seguidos, hashtags seguidos, historial y
búsquedas en una base de datos de verdad, preparada para varios usuarios) sin cambiar cómo se
usa la app. Después, la **fase 2** para guardar el contenido y buscar en todo, y la **fase 3**
cuando se quiera el índice de Telegram o «Para ti» al momento. El login (fase 4) solo cuando
de verdad vaya a haber varias personas.
