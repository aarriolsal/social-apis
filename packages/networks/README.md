# @social-apis/networks

La lista de redes del servidor: `NETWORK_APIS`, el `defineApi` de cada paquete de red, en orden.
De ahí salen las rutas de la pasarela (`apps/api`), los servicios de `bun run start:services`
(cada uno en su `port`), los servidores de fotos y vídeos que admite `/api/download`
(`mediaHosts`) y los trabajos en segundo plano (`refresh`, `collect`, `index`…).

Una red nueva se añade con `bun run new-network <id>` ([docs/ADDING_A_NETWORK.md](../../docs/ADDING_A_NETWORK.md)),
que la pone aquí y en el resto de sitios.

`src/registry.test.ts` comprueba que cada red está en todos ellos: su paquete y su servicio, su
carpeta y definición en la web, su icono, fuera de «Próximamente», su servicio en
`docker-compose.yml` y, si tiene cuenta, que su servicio la gestiona y la extensión puede leer
sus cookies.
