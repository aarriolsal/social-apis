# @social-apis/browser

Cuentas de las redes para lo que solo se ve con sesión, usando Chrome.

## Cómo se conecta una cuenta

1. En la página **Cuentas** de la web, «Conectar» abre una ventana de Chrome **en el ordenador
   del servidor**, con un perfil propio de la aplicación (no tu Chrome personal) y en la página
   de login oficial de la red.
2. Inicias sesión tú, con la verificación en dos pasos o captcha si la red los pide. La
   aplicación no ve ni guarda la contraseña.
3. Cuando aparecen las cookies de sesión, la ventana se cierra sola y la cuenta queda guardada.
4. Después, un Chrome **sin ventana (headless)** con ese mismo perfil hace el trabajo: abre
   las páginas de la red como una persona y lee las respuestas de su API. Así es el propio
   cliente web de la red quien firma las peticiones y renueva las cookies.

## Pegando la sesión del propio navegador

Donde el login del servidor no funciona (la red no se fía de ese navegador o de su IP), en
**Perfil → Cuentas → Pegar sesión** se pegan las cookies de la sesión iniciada en tu navegador:
la cabecera `cookie` de una petición (F12 → Red), el JSON de una extensión como Cookie-Editor
o un `cookies.txt` (`src/cookies.ts` lee los tres). `POST /api/accounts/:red/session`
(`{ cookies }`) se queda solo con las del dominio de la red, exige las de su sesión
(`sessionCookies`: X `auth_token` y `ct0`; Instagram, Threads y TikTok `sessionid`), las mete
en un perfil limpio de la cuenta (`Storage.setCookies`; las de sesión, con un año de vida para
que Chrome las guarde) y abre una página que pide sesión: si la red no la acepta, se borra todo.
La extensión del navegador (`apps/extension`, que la web ofrece para descargar) hace lo mismo
con un clic: lee las cookies de la red en tu navegador y las envía a esa ruta; el servidor
acepta su origen (`chrome-extension://`, `moz-extension://`) solo ahí.
Igual que en el login, las cookies no se registran, no se devuelven y solo quedan en ese perfil.

## Sin pantalla (Docker)

Si el servidor no tiene pantalla (sin `DISPLAY`/`WAYLAND_DISPLAY`, o con
`ACCOUNTS_LOGIN=remote`), la página de login se muestra **dentro de la web**: un Chrome sin
ventana la abre, su imagen llega por Server-Sent Events (`GET /api/accounts/:red/remote/stream`)
y los clics, el scroll y las teclas se reenvían (`POST /api/accounts/:red/remote/input`).
Funciona desde cualquier dispositivo; en el móvil hay un campo para enviar texto.

- Lo que escribes pasa por el servidor hasta ese Chrome: no se registra ni se guarda. Viaja
  como cualquier petición a la app, así que fuera de casa entra por Tailscale o HTTPS.
- En Docker no hay llavero: `CHROME_PASSWORD_STORE=basic`, así que las cookies las protegen
  los permisos del volumen (`/data`, `700`, usuario `bun`).
- El sandbox de Chrome necesita namespaces de usuario que Docker no da (`--no-sandbox`): la
  barrera es el contenedor, que corre sin root y solo visita las webs de las redes.
- Si el contenedor se para con Chrome abierto, el bloqueo del perfil se limpia al volver.

Variables: `CHROME_BIN`, `CHROME_FLAGS`, `CHROME_PASSWORD_STORE`, `ACCOUNTS_LOGIN`.

## Seguridad

- Las cookies quedan en el perfil de Chrome, cifradas con una clave del **llavero de GNOME**
  (`--password-store=gnome-libsecret`: en disco empiezan por `v11`), no con la clave fija de
  respaldo de Chrome.
- Los perfiles y los datos están en `DATA_DIR` (por defecto `~/.local/share/social-apis`),
  con permisos `700`/`600`, fuera del repositorio. `accounts.json` solo guarda IDs, nombres y
  fechas.
- La aplicación nunca escribe las cookies en ficheros propios, no las devuelve por la API ni
  las saca en los logs.
- DevTools solo escucha en `127.0.0.1`, en un puerto libre.
- «Desconectar» cierra su Chrome y borra el perfil entero.
- Toda la API está detrás del login de la aplicación (ver `apps/api/src/auth.ts`).

## Uso desde otros paquetes

```ts
import { withAccount, markExpired, AccountError } from '@social-apis/browser'

const bodies = await withAccount('x', (page) =>
  page.capture(
    (url) => url.includes('/SearchTimeline'),
    () => page.goto('https://x.com/search?q=…'),
  ),
)
```

`withAccount` lanza `AccountError` (`account_required`, `session_expired`, `busy`) que la API
devuelve como 412 / 409. Cada cuenta tiene un solo Chrome sin ventana, con las tareas en
cola, que se cierra tras 3 minutos sin uso.

`withVisitor(work)` hace lo mismo en un Chrome **anónimo** (perfil `browser-profiles/visitor`, sin
login): para páginas públicas cuyos datos pide la propia web firmados, como los vídeos y comentarios
de TikTok.

## Limitaciones

- Con pantalla, la ventana de login se abre en el escritorio del servidor (sin pantalla se ve
  en la web, ver arriba).
- Usa cuentas secundarias: el uso automatizado va contra las normas de estas redes.
- Instagram y Threads se pueden conectar, pero aún no tienen funciones con sesión.
