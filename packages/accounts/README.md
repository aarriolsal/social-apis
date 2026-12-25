# @social-apis/accounts

Cuentas de las redes para lo que solo se ve con sesión. **Sin navegador**: la app no abre
Chrome ni ningún otro, ni para iniciar sesión ni para leer datos (ver `CLAUDE.md`). Con las
cookies de la sesión, cada red hace las mismas peticiones HTTP que su web.

## Cómo se conecta una cuenta

1. Inicias sesión tú en la web oficial de la red, en tu navegador, con la verificación en dos
   pasos o el captcha que pida. La aplicación nunca ve la contraseña.
2. La extensión (`apps/extension`, que la web ofrece para descargar) lee las cookies de esa red
   en tu navegador y las envía con un clic. También se pueden pegar a mano en **Perfil →
   Cuentas → Pegar sesión**: la cabecera `cookie` de una petición (F12 → Red), el JSON de una
   extensión como Cookie-Editor o un `cookies.txt` (`src/cookies.ts` lee los tres).
3. `POST /api/accounts/:red/session` (`{ cookies }`) se queda solo con las del dominio de la
   red y exige las de su sesión (`sessionCookies`: X `auth_token` y `ct0`; Instagram, Threads
   y TikTok `sessionid`). Después le pregunta a la red si valen (`check` en `src/networks.ts`).
   Si no las acepta, no se guarda nada. El servidor acepta el origen de la extensión
   (`chrome-extension://`, `moz-extension://`) solo en esta ruta.

La comprobación de cada red es una petición que su web hace con sesión:

| Red       | Petición                                         | Qué da                       |
| --------- | ------------------------------------------------ | ---------------------------- |
| X         | `api.x.com/1.1/account/multi/list.json`          | 401 sin sesión, y el @nombre |
| Instagram | `instagram.com/api/v1/accounts/current_user/`    | el @nombre                   |
| Threads   | `threads.com/activity` (redirige al login si no) | si sigue la sesión           |
| TikTok    | `tiktok.com/passport/web/account/info/`          | el @nombre                   |

«Comprobar» (`POST /api/accounts/:red/check`) la repite. Si la red no responde, no se concluye
nada y el estado sigue igual.

## Uso desde otros paquetes

```ts
import { sessionOf, updateSession, markExpired, AccountError } from '@social-apis/accounts'

const cookies = sessionOf('x') // lanza AccountError si no hay cuenta o caducó
const response = await fetch(url, { headers: { cookie: cookieHeader(cookies), 'x-csrf-token': cookies.ct0 } })
updateSession('x', response.headers.getSetCookie()) // X renueva ct0 así, como en su web
if (response.status === 401) markExpired('x')
```

`sessionOf` lanza `AccountError` (`account_required`, `session_expired`), que la API devuelve
como 412. `sessionHeader(red)` da directamente la cabecera `cookie`.

## Qué se guarda y dónde

Todo está en `DATA_DIR` (por defecto `~/.local/share/social-apis`; en Docker, el volumen
`/data`), con permisos `700`/`600` y fuera del repositorio, en una carpeta por usuario de la
app (`users/<id>/`: de quién es la petición lo dice `requestUser()` de `@social-apis/core`).
Sin base de datos no hay usuarios y van directamente en `DATA_DIR`. Las que había antes en
`DATA_DIR` pasan al usuario por defecto al arrancar la pasarela (`adoptAccounts`); al borrar un
usuario se borran las suyas (`forgetUserAccounts`):

- `account-<red>.json`: id, @nombre, fechas y estado. No contiene secretos.
- `session-<red>.json`: las cookies de la sesión. Solo lo lee el servicio de esa red. Nunca se
  registra en el log, nunca sale por la API y nunca va a la base de datos.

«Desconectar» borra los dos. Si cierras sesión en tu navegador, la red puede invalidar también
esta: vuelve a enviarla con la extensión.

## Limitaciones

- Usa cuentas secundarias: el uso automatizado va contra las normas de estas redes.
- Instagram y Threads se pueden conectar, pero aún no tienen funciones con sesión.
