# Extensión «Social APIs: enviar sesión»

Envía a tu app la sesión iniciada en tu navegador de X, Instagram, Threads o TikTok, sin
copiar cookies a mano. Es la misma ruta que «Pegar sesión» (`POST /api/accounts/:red/session`,
con las cookies en el formato de exportación de Cookie-Editor): la app se queda solo con las
del dominio de la red, pregunta a la red si la sesión vale y la guarda en un archivo privado del
servicio de esa red, que la usa en sus peticiones (la app no abre ningún navegador).

- Una sola extensión (WebExtensions, Manifest V3) para Chrome, Edge, Brave, Opera, Vivaldi y
  Firefox 128+.
- Permisos: `cookies` y los dominios de las redes; el de la dirección de tu app se pide al
  guardarla. Solo guarda esa dirección (`storage`); las cookies van directas a tu app.
- `content.js` avisa a la web de que está instalada: con `scripting` se registra solo para la
  dirección de tu app (al abrir la ventana de la extensión, y se mueve si la cambias) y deja
  en su página `data-social-apis-extension="<versión>"` en `<html>`. No lee nada de la página.
  **Perfil → Cuentas** dice entonces «Instalada». Tras actualizarla, ábrela una vez.
- El servidor acepta el origen `chrome-extension://`/`moz-extension://` solo en esa ruta
  (`packages/core/src/server/service.ts`).
- Va con la sesión de la app de ese mismo navegador (`credentials: 'include'`, con su cookie):
  hay que haber entrado en la app en él, y la sesión de la red se guarda para ese usuario. Sin
  sesión en la app, la ventana lo dice.
- `pack.ts` la empaqueta en `apps/web/dist/social-apis-extension.zip` al compilar la web; la
  app la ofrece en **Perfil → Cuentas**.

## Instalarla

- **Chrome y derivados**: descomprime el zip, abre `chrome://extensions`, activa «Modo de
  desarrollador» y pulsa «Cargar descomprimida» eligiendo la carpeta.
- **Firefox**: `about:debugging#/runtime/this-firefox` → «Cargar complemento temporal…» y
  elige el zip. Así dura hasta cerrar Firefox; para dejarla fija hay que firmarla en
  addons.mozilla.org (gratis, sin publicarla) o usar Firefox Developer Edition / Nightly con
  `xpinstall.signatures.required` a `false`.
