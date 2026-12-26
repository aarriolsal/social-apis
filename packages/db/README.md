# @social-apis/db

La base de datos de la app (PostgreSQL), con [Drizzle ORM](https://orm.drizzle.team) sobre el
cliente de Postgres que trae Bun. La pasarela (`apps/api`) sirve con ella seguidos,
historial y el archivo; cada servicio de red guarda en ella lo que pasa por él (`startRecorder`).

| Fichero                  | Contenido                                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `src/schema.ts`          | Las tablas: `follows` (seguidos) y `visits` (historial), por id de usuario (los usuarios son del servicio `users`)                    |
| `src/client.ts`          | Conexión (`DATABASE_URL` + `DATABASE_PASSWORD_FILE`) y migraciones al abrir                                                           |
| `src/library.ts`         | Seguir, dejar de seguir, visitas, borrar historial, importar del navegador                                                            |
| `src/content.ts`         | Guardar perfiles y publicaciones (con hashtags, menciones, enlaces y cifras) y la retención                                           |
| `src/contentSearch.ts`   | Buscar publicaciones (filtros, cifras por día, hashtags más usados, totales)                                                          |
| `src/contentProfiles.ts` | Buscar perfiles y la evolución de uno                                                                                                 |
| `src/contentFollows.ts`  | «Para ti»: lo último de lo seguido y lo nuevo desde que se vio                                                                        |
| `src/contentText.ts`     | Hashtags, menciones y enlaces de un texto                                                                                             |
| `src/contentValues.ts`   | Cifras y fechas tal como se guardan                                                                                                   |
| `src/jobs.ts`            | La lista de trabajos: sincronizar con lo seguido, coger lo que toca sin repetir, anotar el resultado, índice y candidatos de Telegram |
| `src/jobsRuns.ts`        | Cada ejecución de un trabajo: guardarla, listarla, podarla y el resumen de la recolección                                             |
| `src/jobsSettings.ts`    | Los ajustes de los trabajos cambiados desde la web                                                                                    |
| `src/jobsGone.ts`        | Posts de perfiles seguidos que quizá se borraron, y lo que respondió su página                                                        |
| `src/recorder.ts`        | `startRecorder()`: abre la base (reintentando) y guarda lo que devuelven los endpoints con `store`                                    |
| `src/apiTypes.ts`        | Tipos de las respuestas de `/api/content/*` (sin código, para la web)                                                                 |
| `drizzle/`               | Migraciones SQL versionadas (generadas desde `schema.ts`)                                                                             |

## Tablas

| Tabla                          | Qué guarda                                                                                                                                                                                                                                                                                                                                |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `legacy_users`, `legacy_roles` | Los usuarios y roles de antes del servicio `users` (`apps/users`, que ahora es su dueño), guardados para poder volver atrás. Nada los usa                                                                                                                                                                                                 |
| `follows`                      | Lo que sigue cada usuario: red, tipo (`profile`, `post`, `tag`, `search`, `place`, `community`), clave, cómo mostrarlo (etiqueta, subtítulo, imagen, ruta), desde cuándo y cuándo vio por última vez lo que publica (`seen_at`: lo de después es «nuevo»). Una vez por usuario y elemento, sin distinguir mayúsculas                      |
| `visits`                       | Su historial: lo mismo, con la última visita, cuántas veces y, en una búsqueda, con qué cuenta de la red se hizo (`account`). Se guardan las 1000 últimas por usuario                                                                                                                                                                     |
| `profiles`                     | Perfiles de cualquier red, una vez por red y @nombre: nombre, bio, avatar, cifras, vistos por primera y última vez. Índice de trigramas para encontrar nombres parecidos                                                                                                                                                                  |
| `posts`                        | Publicaciones de cualquier red, una vez por red e id: autor, texto (el más largo visto), fecha, multimedia, cifras, ruta en la app y una columna `tsvector` generada (sin acentos) para buscar Las de perfiles seguidos que su red deja de mostrar llevan `missing_at` (primer «no existe») y `deleted_at` (confirmado una hora después). |
| `hashtags`, `post_hashtags`    | Hashtags sin `#`, en minúsculas y sin acentos, y en qué publicaciones salen                                                                                                                                                                                                                                                               |
| `post_mentions`, `post_links`  | @nombres que menciona y enlaces (con su dominio)                                                                                                                                                                                                                                                                                          |
| `metric_snapshots`             | Cifras de perfiles y publicaciones a lo largo del tiempo (como mucho una por hora cada uno)                                                                                                                                                                                                                                               |
| `post_sources`                 | De qué cosa seguible viene cada publicación cuando no es su autor (etiqueta, lugar, comunidad), para «Siguiendo»                                                                                                                                                                                                                          |
| `crawl_targets`                | Trabajos en segundo plano: qué refrescar (lo seguido, los índices de las redes), cada cuánto, cuándo toca, último error, fallos seguidos y hasta dónde se ha leído su historia                                                                                                                                                            |

Extensiones: `unaccent` y `pg_trgm` (vienen con PostgreSQL), con `f_unaccent()`, una versión
inmutable de `unaccent` para poder indexar.

## Cambiar el esquema

1. Editar `src/schema.ts`.
2. `bun run generate` en este paquete: escribe la siguiente migración en `drizzle/`.
3. Al arrancar, la pasarela la aplica (con un bloqueo, por si arrancan dos instancias a la vez).

## Tests

Contra una base de pruebas real, que se vacía (sin `TEST_DATABASE_URL` se saltan). Lo más
sencillo es `bun run test:integration` en la raíz (la crea en un contenedor de prueba); o contra
la de `docker compose`:

```sh
docker compose exec -T db psql -U social_apis -c 'CREATE DATABASE social_apis_test'   # una vez
TEST_DATABASE_URL=postgres://social_apis@127.0.0.1:5432/social_apis_test \
DATABASE_PASSWORD_FILE=~/.local/share/social-apis/db-password bun test
```
