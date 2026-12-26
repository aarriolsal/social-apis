# 0002. Un servicio por red y una pasarela

## Contexto

Con todas las redes en un proceso, una que falla, se cuelga o cambia su API se lleva al resto, y
la sesión de cada cuenta la puede leer cualquier parte del código.

## Decisión

Cada red es un servicio independiente (`packages/<red>/src/server.ts`, con `serveNetwork`) y
`apps/api` es la pasarela: sirve la web, decide quién es cada petición y reenvía `/api/<red>` a
`<RED>_SERVICE_URL`. Sin esa variable la red se monta dentro de la pasarela, así que todo sigue
funcionando en un solo proceso para desarrollo. Las rutas de cada red salen de su `defineApi`, con
los mismos nombres en todas; la sesión de una cuenta solo la lee el servicio de su red.

## Consecuencias

- Un servicio caído deja sus rutas en 503 y el resto sigue; `/api/health` dice cuál.
- Hay que pasar entre servicios quién es el usuario: con un token firmado (ADR 0004), nunca con
  lo que mande el cliente.
- Añadir una red es crear su paquete con `bun run new-network`; nada fuera de él la nombra.

## Estado

Aceptada.
