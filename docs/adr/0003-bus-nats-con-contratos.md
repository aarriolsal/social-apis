# 0003. Bus NATS con credencial por servicio y contratos tipados

## Contexto

Los servicios necesitan decirse cosas (latidos, eventos de usuarios, peticiones a `users`,
`auth` o `backup`) sin depender de que el otro esté levantado y sin que uno pueda hablar en nombre
de otro.

## Decisión

Un bus NATS con una NKey por servicio: el servidor solo conoce su clave pública, la semilla es un
secreto montado y los permisos de cada uno (qué temas publica y escucha) los genera
`bun run nats:setup` desde `busAccess`. Los temas, el formato de cada mensaje y su `parse…` viven
solo en `packages/contracts`; un mensaje se comprueba al llegar, nunca se da por bueno. Todo
servicio arranca con `startService` (bus, latido, apagado limpio). Por el bus nunca van las
respuestas grandes.

## Consecuencias

- Un servicio nuevo necesita su entrada en `busAccess` y su credencial.
- Lo que el servidor NATS no permite no llega: un servicio no puede latir por otro ni leer las
  respuestas de otro.
- Sin `NATS_URL` no hay bus y cada servicio funciona como puede (desarrollo, tests).

## Estado

Aceptada.
