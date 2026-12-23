# Extensión «Social APIs: enviar sesión»

Envía a tu app la sesión iniciada en tu navegador de X, Instagram, Threads o TikTok, sin
copiar cookies a mano. Es la misma ruta que «Pegar sesión» (`POST /api/accounts/:red/session`,
con las cookies en el formato de exportación de Cookie-Editor): la app se queda solo con las
del dominio de la red, comprueba la sesión y la guarda en el perfil de Chrome de la cuenta.

- Una sola extensión (WebExtensions, Manifest V3) para Chrome, Edge, Brave, Opera, Vivaldi y
  Firefox 128+.
- Permisos: `cookies` y los dominios de las redes; el de la dirección de tu app se pide al
  guardarla. Solo guarda esa dirección (`storage`); las cookies van directas a tu app.
- El servidor acepta el origen `chrome-extension://`/`moz-extension://` solo en esa ruta
  (`packages/core/src/server/service.ts`).
- `pack.ts` la empaqueta en `apps/web/dist/social-apis-extension.zip` al compilar la web; la
  app la ofrece en **Perfil → Cuentas**.

## Instalarla

- **Chrome y derivados**: descomprime el zip, abre `chrome://extensions`, activa «Modo de
  desarrollador» y pulsa «Cargar descomprimida» eligiendo la carpeta.
- **Firefox**: `about:debugging#/runtime/this-firefox` → «Cargar complemento temporal…» y
  elige el zip. Así dura hasta cerrar Firefox; para dejarla fija hay que firmarla en
  addons.mozilla.org (gratis, sin publicarla) o usar Firefox Developer Edition / Nightly con
  `xpinstall.signatures.required` a `false`.
