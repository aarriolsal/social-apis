# Propuesta: Telegram, WhatsApp, WeChat y otras apps de mensajería

Estado: fase 1 (canales públicos de Telegram) **hecha**: ver `packages/telegram`. El resto,
propuesta. Comprobaciones hechas desde el servidor de la app el 23-12-2026.

## Resumen

Las apps de mensajería no son redes sociales: casi todo lo que hay en ellas es privado (chats
y grupos cifrados o cerrados). Lo único comparable a lo que ya hace la app (leer contenido
público sin cuenta) son los **canales públicos de Telegram**. El resto, o no tiene contenido
público, o solo se puede leer con métodos que van contra sus normas.

| App          | Sin cuenta                                                                                                   | Con cuenta                                                                                                     | Viabilidad                         | Recomendación                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------ |
| **Telegram** | Canales públicos completos: mensajes, fotos, vídeos, visualizaciones, paginación y búsqueda dentro del canal | API oficial (MTProto) con la cuenta del usuario: sus chats, grupos y búsqueda global de canales                | **Alta** (canales) / media (chats) | Fase 1: canales públicos. Fase 3, opcional: chats con cuenta |
| **WhatsApp** | Solo la ficha de un canal: nombre, foto, descripción, nº de seguidores                                       | Ninguna API para leer chats o canales; las librerías no oficiales van contra sus condiciones y acaban en baneo | **Baja**                           | Solo la ficha del canal cuando aparece un enlace             |
| **WeChat**   | Nada desde un servidor: artículos y búsqueda devuelven una verificación                                      | Sin API para cuentas personales; los bots no oficiales van contra sus normas                                   | **Muy baja**                       | No integrar                                                  |
| Discord      | Nada útil (servidores tras login; el widget solo da nombres en línea)                                        | Bot oficial, solo en servidores donde lo añade un administrador                                                | Media, para servidores propios     | Fuera del alcance                                            |
| Signal       | Nada                                                                                                         | Sin API pública                                                                                                | Nula                               | No integrar                                                  |

## Qué se ha comprobado

- `t.me/s/durov`: 21 mensajes con texto, 20 contadores de visualizaciones, fotos y enlace
  `?before=<id>` para los anteriores. `t.me/s/telegram?q=update`: 20 resultados de búsqueda
  dentro del canal. `t.me/<canal>`: ficha con suscriptores. Todo sin cookies ni cuenta.
- `whatsapp.com/channel/<id>` (canales reales): solo `og:title`, `og:image` y «Canal • 586
  seguidores». Con el enlace de una actualización concreta (`/channel/<id>/454`) la página es
  la misma: el contenido solo se ve en la app.
- `mp.weixin.qq.com/s/<id>` (artículo real): devuelve la página «环境异常» («entorno
  anómalo») con verificación. `weixin.sogou.com` (el buscador de artículos): respuesta vacía.
  Resolver esas verificaciones automáticamente queda descartado (norma del proyecto).

## Telegram

### Fase 1: canales públicos, sin cuenta (hecha)

Encaja tal cual en la arquitectura actual, como una red más:

**Paquete `packages/telegram`** (misma forma que los demás: `client.ts`, `fetch.ts`, `map.ts`,
`api.ts`), leyendo las páginas públicas `t.me/s/<canal>` como TikTok o Instagram leen las suyas:

| Endpoint                                             | Qué da                                                                                         |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `GET /api/telegram/channels/:username`               | Ficha: nombre, foto, descripción, suscriptores, si está verificado                             |
| `GET /api/telegram/channels/:username/posts?before=` | Unos 20 mensajes por página: texto, fotos, vídeos, enlaces, visualizaciones, fecha, reacciones |
| `GET /api/telegram/channels/:username/search?q=`     | Mensajes del canal que contienen el texto                                                      |
| `GET /api/telegram/posts/:username/:id`              | Un mensaje (`t.me/<canal>/<id>`)                                                               |

**En la web** (`apps/web/src/networks/telegram`), con su definición:

- `find.profiles`: el canal cuyo @nombre es lo buscado (sin cuenta no hay búsqueda global de
  canales, como pasa con X).
- `find.posts`: si se sigue algún canal, sus mensajes que contienen el texto.
- `feed`: «Para ti» con los canales seguidos (como un perfil de cualquier otra red).
- `search`: abre enlaces `t.me/...` y `@canal`.
- `textLinks`: menciones a canales y enlaces `t.me` dentro de la app.
- Páginas: canal (ficha + mensajes con «Cargar anteriores» + buscador del canal) y mensaje.

Límites: solo canales con vista pública (la mayoría; el dueño puede desactivarla). Los grupos y
los canales privados no se ven. Telegram limita las peticiones por IP: caché de un par de
minutos como en el resto.

### Fase 3 (opcional): chats con la cuenta del usuario (esfuerzo grande)

Telegram permite clientes propios con su API oficial (MTProto): cada desarrollador pide un
`api_id`/`api_hash` en my.telegram.org, y el usuario inicia sesión con su número y el código que
le llega (y su contraseña de verificación en dos pasos si la tiene). Con una librería como
GramJS (TypeScript) daría: lista de chats, mensajes de chats y grupos, búsqueda global de
canales públicos y lectura de canales sin vista web.

Cómo se gestionaría:

- **Login dentro de la app, hecho por el usuario.** Página «Perfil» (cuentas de las redes) → Telegram → número →
  código → contraseña 2FA si hay. La app no guarda nunca el código ni la contraseña.
- **Sesión cifrada** en `DATA_DIR`, con permisos solo para el usuario de la app, como los
  perfiles de Chrome. Nunca sale por la API ni en el log. «Desconectar» la borra y cierra la
  sesión en Telegram.
- **Solo lectura** al principio: sin enviar mensajes, unirse a grupos ni marcar como leído.
- **Sin guardar mensajes:** se leen al momento y como mucho se cachean unos minutos en
  memoria; son datos personales de terceros (RGPD).
- **Respetar los límites de Telegram** (`FLOOD_WAIT`): esperar lo que diga, sin rotar cuentas.

**Requisito previo importante:** la app ya no tiene login. Con una cuenta de Telegram
conectada, cualquiera que llegue al puerto podría leer los chats privados del usuario. Antes de
esta fase hay que elegir una de estas dos cosas:

1. Que la app solo escuche en `127.0.0.1` (solo desde el propio ordenador), o
2. Volver a proteger con contraseña al menos la sección de mensajes privados.

Sin eso, la fase 3 no debería hacerse.

En la web sería una sección nueva («Mensajes»), separada de las redes: lista de chats a la
izquierda y conversación a la derecha. No se mezcla con «Para ti» ni con la búsqueda general,
para que lo privado no aparezca junto a lo público.

## WhatsApp

- **Sin cuenta**, la web solo da la ficha de un canal (nombre, foto, descripción, seguidores),
  no sus publicaciones. WhatsApp dice que las actualizaciones de un canal son visibles para
  cualquiera, pero solo dentro de la app.
- **Con cuenta**: la API oficial (WhatsApp Business Platform) es para que una empresa envíe y
  reciba mensajes de sus clientes, no para leer chats personales ni canales. Las librerías que
  imitan WhatsApp Web (Baileys, whatsapp-web.js) van contra sus condiciones y los números que
  las usan acaban baneados: quedan descartadas por las normas del proyecto.

Propuesta (esfuerzo pequeño): cuando un post de cualquier red enlace a
`whatsapp.com/channel/<id>`, enseñar una tarjeta con la ficha del canal (endpoint
`GET /api/whatsapp/channels/:id`) y el botón «Abrir en WhatsApp». No merece una red propia.

## WeChat

- Desde el servidor, tanto los artículos públicos de las cuentas oficiales
  (`mp.weixin.qq.com/s/...`) como su buscador (Sogou) piden una verificación. Superarla
  exigiría resolverla automáticamente o camuflar el navegador, y las dos cosas quedan fuera.
- Para cuentas personales no hay API. La de cuentas oficiales solo sirve para gestionar la
  propia cuenta oficial, que hay que registrar (con más requisitos fuera de China). Los bots no
  oficiales (Wechaty y similares) van contra sus normas, y las cuentas se bloquean.

Propuesta: no integrar. Como mucho, mantener el enlace hacia WeChat cuando aparezca en un post.

## Otras

- **Discord**: sin login no se ve nada útil. Su API de bots es oficial, pero el bot solo lee
  los servidores a los que lo añade un administrador. Tendría sentido para leer servidores
  propios, no para explorar. Fuera del alcance de esta app.
- **Signal**: sin contenido público ni API. No integrable.
- **LINE, Viber, KakaoTalk**: mismo caso que WhatsApp (sin contenido público útil, y sus APIs
  oficiales son de cuentas de empresa para hablar con clientes).

## Plan propuesto

| Fase | Qué                                                                | Esfuerzo  | Requisitos                                                                                                  |
| ---- | ------------------------------------------------------------------ | --------- | ----------------------------------------------------------------------------------------------------------- |
| 1    | Telegram, canales públicos, como red nueva (paquete + carpeta web) | **Hecha** | Ninguno                                                                                                     |
| 2    | Tarjeta de canales de WhatsApp en los enlaces de los posts         | Pequeño   | Ninguno                                                                                                     |
| 3    | Telegram con cuenta: sección «Mensajes» de solo lectura            | Grande    | Restringir el acceso a la app (solo `localhost` o contraseña para esa sección), `api_id` propio de Telegram |
| —    | WhatsApp (chats), WeChat, Signal                                   | —         | No viables sin ir contra sus normas                                                                         |
