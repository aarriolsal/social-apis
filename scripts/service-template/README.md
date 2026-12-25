# **NAME**

Servicio de la app hecho con `bun run new-service`. Sus rutas (`src/routes.ts`) están en
`/api/__NAME__/…`: la pasarela lo encuentra por su latido (que dice su puerto, **PORT**, y el
permiso que necesitan: **PERMISSION_TEXT**) y le reenvía cada petición con un token para el
usuario que la hace (`requestUser()`). Sin un token válido no atiende nada salvo `/api/health`.

- Lo que necesite del bus además de lo básico: su entrada en `busAccess`
  (`packages/contracts/src/access.ts`) y `bun run nats:setup`.
- Ponerlo en marcha: `bun run nats:setup`, `docker compose kill -s HUP nats` y
  `docker compose up -d --build __NAME__`.
