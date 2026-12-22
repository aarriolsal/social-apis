# CLAUDE.md

APIs no oficiales de Threads, Instagram, X y TikTok (sin las APIs oficiales) y una web para
explorar sus datos. Monorepo de Bun: `apps/api` (servidor Hono), `apps/web` (React + Vite),
`packages/<red>` (un cliente por red), `packages/browser` (cuentas en Chrome),
`packages/core` (tipos comunes).

Documentación: `docs/ARCHITECTURE.md` (todo el sistema), `docs/FRONTEND.md` (la web),
`docs/ADDING_A_NETWORK.md` (añadir una red), y el `README.md` de cada paquete (sus endpoints,
límites y de dónde sale cada dato). Mantenlos al día cuando cambies algo de lo que cuentan.

## Comandos

```sh
bun install
bun run dev                     # API en :3001 + web en :5173 (Vite reenvía /api)
bun run typecheck               # tsc de todos los paquetes
bun test                        # tests de los paquetes (sin red)
(cd apps/web && bun run lint)   # oxlint
bun run format                  # Prettier (sin ;, comillas simples, 140 columnas)
bun run build                   # web en apps/web/dist
bun run start                   # API que sirve también la web compilada (PORT, por defecto 3001)
```

Si `bun` no está en el PATH: `npx -y bun …`. Antes de dar algo por terminado: typecheck, tests,
lint, `format:check` y build limpios, y probarlo en el navegador si toca la web.

## Cómo está hecho

- **Paquete de una red** (`packages/<red>/src`), igual en todas: `client.ts` (su `NetworkError`,
  token/sesión con `renewable`, caché con `createCache`), `fetch.ts` (datos crudos o `null`),
  `types.ts`, `map.ts`, `api-types.ts` (tipos para la web, `ReturnType` de los mapeos) y
  `api.ts` (sus endpoints con `defineApi`/`endpoint`/`param` de `@social-apis/core/server`: de
  ahí salen las rutas, la validación, `?raw=1` y el catálogo). No escribas rutas Hono a mano ni
  traduzcas errores por red: `apps/api` monta `NETWORK_APIS` y traduce `NetworkError` igual
  para todas. Rutas con los mismos nombres en todas las redes (`/users/:username`, `/posts/:id`,
  `/search?q=`…).
- **Web**: cada red vive en `apps/web/src/networks/<red>/` y exporta su `NetworkDefinition`
  desde `index.tsx` (contrato en `networks/types.ts`); `networks/index.ts` las registra. Menú,
  rutas, inicio, buscadores, búsqueda general, «Para ti», tendencias, directos y cuentas se
  construyen a partir de ellas: no añadas `if (network === 'x')` fuera de la carpeta de la red;
  añade un campo a la definición.
- Dependencias de la web: `app → pages → networks → components, lib`. `components/` y `lib/`
  no conocen las redes (salvo `components/library`, vía `networkById`). Una red no importa
  de otra.
- Publicaciones de cualquier red: `FeedEntry` (`lib/feed.ts`), creadas por `<red>Entry()` en
  `networks/<red>/feed.ts`. Listas de varias redes: `Source` + `useSources` + `interleave`
  (`lib/sources.ts`).
- CSS: `styles/{base,components,app,pages}.css` y `networks/<red>/styles.css` (lo que solo usa
  esa red). Variables en `base.css`; el color de la red actual en `--network`.

## Convenciones

- Interfaz y documentación en español; código, nombres y comentarios en inglés.
- Comentarios que explican el porqué, no el qué; sin comentarios de cambios («ahora…»).
- Funciones flecha con exports con nombre. Un `.tsx` de componentes solo exporta componentes.
- Pestañas de una vista en la URL (`useTab`); cada página enseña sus rutas con `JsonLinks`.
- Commits en español, una línea de resumen y cuerpo con el porqué.

## Límites que hay que respetar

- La app **no tiene login** a propósito: no lo reintroduzcas. Lo único que se comprueba es que
  las peticiones que cambian algo vengan de la propia web (`Origin`).
- Cuentas de las redes: el usuario inicia sesión él mismo en el Chrome de la cuenta. Nunca se
  guardan contraseñas de las redes, nunca se registran en el log cookies, sesiones ni lo que
  se escribe en el login remoto, y las sesiones nunca salen por la API.
- Nada de resolver captchas automáticamente, saltarse verificaciones o 2FA, ocultar el
  navegador automatizado (stealth) ni rotar perfiles o identidades.
- Los datos de `DATA_DIR` (perfiles de Chrome) no se copian ni se suben.

## Despliegue

Dos instancias: una en el host (servicio de usuario `social-apis`, puerto 3001), que es la que
lleva el Chrome de TikTok, y la de Docker (puerto 3010), que le pide eso con
`TIKTOK_DELEGATE_URL`. Tras un cambio:

```sh
systemctl --user restart social-apis
docker build -q -t social-apis . && docker rm -f social-apis && docker run -d --name social-apis \
  --restart unless-stopped -p 3010:3000 -v social-apis-data:/data \
  --add-host=host.docker.internal:host-gateway \
  -e TIKTOK_DELEGATE_URL=http://host.docker.internal:3001 social-apis
curl localhost:3001/api/health && curl localhost:3010/api/health
```
