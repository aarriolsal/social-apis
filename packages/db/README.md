# @social-apis/db

La base de datos de la app (PostgreSQL), con [Drizzle ORM](https://orm.drizzle.team) sobre el
cliente de Postgres que trae Bun. Solo la usa la pasarela (`apps/api`).

| Fichero | Contenido |
|---|---|
| `src/schema.ts` | Las tablas: `users`, `follows` (seguidos) y `visits` (historial) |
| `src/client.ts` | Conexión (`DATABASE_URL` + `DATABASE_PASSWORD_FILE`) y migraciones al abrir |
| `src/users.ts` | Usuario por defecto, crear y buscar usuarios |
| `src/library.ts` | Seguir, dejar de seguir, visitas, borrar historial, importar del navegador |
| `drizzle/` | Migraciones SQL versionadas (generadas desde `schema.ts`) |

## Tablas

| Tabla | Qué guarda |
|---|---|
| `users` | id (uuid), nombre, si es el usuario por defecto (solo uno), preferencias (`jsonb`), fecha |
| `follows` | Lo que sigue cada usuario: red, tipo (`profile`, `post`, `tag`, `search`, `place`, `community`), clave, cómo mostrarlo (etiqueta, subtítulo, imagen, ruta) y desde cuándo. Una vez por usuario y elemento, sin distinguir mayúsculas |
| `visits` | Su historial: lo mismo, con la última visita y cuántas veces. Se guardan las 1000 últimas por usuario |

## Cambiar el esquema

1. Editar `src/schema.ts`.
2. `bun run generate` en este paquete: escribe la siguiente migración en `drizzle/`.
3. Al arrancar, la pasarela la aplica (con un bloqueo, por si arrancan dos instancias a la vez).

## Tests

Contra una base de pruebas real, que se vacía (sin `TEST_DATABASE_URL` se saltan):

```sh
docker compose exec -T db psql -U social_apis -c 'CREATE DATABASE social_apis_test'   # una vez
TEST_DATABASE_URL=postgres://social_apis@127.0.0.1:5432/social_apis_test \
DATABASE_PASSWORD_FILE=~/.local/share/social-apis/db-password bun test
```
