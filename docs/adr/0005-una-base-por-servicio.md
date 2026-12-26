# 0005. Una base de datos por servicio y eventos con outbox

## Contexto

Con una sola base, cualquier servicio podía leer o escribir los usuarios, las contraseñas o las
sesiones de otro, y una migración de uno podía romper a los demás.

## Decisión

`users` y `auth` tienen su propia base y su propio usuario de PostgreSQL (`bun run db:setup`),
que no llega a las demás. Los demás preguntan por el bus. Cada cambio de un usuario es un evento
que se escribe en la misma transacción (outbox) y se publica en JetStream (`consumeEvents`). Lo
que otro servicio guarda de un usuario va por id, sin clave ajena, y se limpia con el evento
`user-deleted`.

## Consecuencias

- No hay JOIN entre bases: lo que se necesita de otro servicio se pide o se recibe por eventos.
- Un evento puede llegar más de una vez: quien lo recibe tiene que poder repetirlo sin daño.

## Estado

Aceptada.
