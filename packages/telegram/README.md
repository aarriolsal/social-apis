# @social-apis/telegram

Telegram sin cuenta: lo que `t.me` enseña a cualquiera. La ficha de cualquier @nombre público
(canal, grupo, persona o bot), la vista pública de los canales (sus mensajes, con paginación y
búsqueda), un mensaje suelto y los comentarios de los canales con grupo de discusión. No usa
cookies, login ni claves de API: lee las páginas HTML de `t.me` y sus widgets.

| Fichero                            | Contenido                                                                                                                  |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `src/client.ts`                    | Descarga de páginas de `t.me`, caché breve y errores (`TelegramApiError`)                                                  |
| `src/fetch.ts`                     | Ficha, vista pública de un canal, búsqueda, mensaje y comentarios: las páginas tal cual                                    |
| `src/map.ts`                       | Lectura del HTML (con `node-html-parser`) al JSON de la API                                                                |
| `src/mapPost.ts`                   | Un mensaje: texto, fotos, vídeos, encuesta, respuesta, reenvío y reacciones                                                |
| `src/mapHtml.ts`                   | Lo común para leer el HTML: texto, cifras, estilos y texto enriquecido                                                     |
| `src/api.ts`                       | Sus endpoints, declarados con `defineApi` (`@social-apis/core/server`): rutas, parámetros, catálogo de `GET /api/telegram` |
| `src/types.ts` / `src/apiTypes.ts` | Página cruda (`{ url, html }`) / tipos del JSON de la API                                                                  |

## Endpoints

| Ruta                                                                | Qué devuelve                                                                                                                                                                                                                                                                             | De dónde sale                             |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `GET /api/telegram/users/:username`                                 | Ficha de cualquier @nombre: tipo (`channel`, `group`, `user`, `bot`), título, descripción, foto, verificado; suscriptores (canal), miembros y en línea (grupo), usuarios al mes (bot); de los canales con vista pública, contadores de fotos, vídeos, archivos y enlaces (`has_preview`) | `t.me/<nombre>` y `t.me/s/<nombre>`       |
| `GET /api/telegram/search/users?q=`                                 | El @nombre escrito (`@durov`, `durov` o un enlace `t.me/...`), si existe                                                                                                                                                                                                                 | `t.me/<nombre>`                           |
| `GET /api/telegram/channels/:username`                              | Cabecera de la vista pública: título, foto, descripción, suscriptores y contadores                                                                                                                                                                                                       | `t.me/s/<nombre>`                         |
| `GET /api/telegram/channels/:username/posts?before=&after=&around=` | Unos 20 mensajes (del más antiguo al más reciente) y `next_before`/`next_after` para seguir                                                                                                                                                                                              | `t.me/s/<nombre>`                         |
| `GET /api/telegram/channels/:username/search?q=&before=`            | Mensajes del canal que contienen el texto o la #etiqueta                                                                                                                                                                                                                                 | `t.me/s/<nombre>?q=`                      |
| `GET /api/telegram/channels/:username/posts/:id`                    | Un mensaje                                                                                                                                                                                                                                                                               | `t.me/<nombre>/<id>?embed=1`              |
| `GET /api/telegram/channels/:username/posts/:id/comments?limit=`    | Hasta 100 comentarios (los últimos), el total y si el canal tiene comentarios (`available`)                                                                                                                                                                                              | `t.me/<nombre>/<id>?embed=1&discussion=1` |

De cada mensaje: texto (con emojis y saltos de línea) y los enlaces cuyo texto no es la
dirección, fotos y vídeos (con su MP4 y su duración; los álbumes, todos), documentos y audios,
notas de voz, stickers, ubicaciones, encuestas, vista previa del enlace, a qué mensaje responde,
de dónde se reenvió, firma del autor, fecha, si se editó, visualizaciones, reacciones (emoji,
emoji personalizado o Estrellas, y su número) y si es un aviso del canal (`is_service`).
`incomplete`: Telegram solo lo enseña en su app. Con `?raw=1`, la página HTML tal cual
(`{ url, html }`).

Las fotos y vídeos están en el CDN de Telegram (`cdn*.telesco.pe`), que los sirve a cualquiera:
la web los carga directamente.

## Límites sin cuenta

- **Solo los canales tienen vista pública** (y su dueño puede desactivarla: entonces
  `has_preview` es `false`). De grupos, personas y bots solo se ve la ficha.
- **No hay buscador global** de canales ni de mensajes: se busca dentro de un canal, o se abre un
  @nombre exacto.
- **Comentarios**: solo en canales con grupo de discusión, y como mucho los 100 últimos de un
  mensaje (el widget no deja pasar de página sin JavaScript).
- Los enlaces de invitación (`t.me/+...`), los packs de stickers y las historias no se leen.
- Telegram limita las peticiones por IP: las páginas se guardan 2 minutos y, si limita, la API
  responde 503.

Con la API oficial (MTProto) y la cuenta del usuario se podría leer más (chats, grupos,
búsqueda global): ver [la propuesta](../../docs/PROPUESTA_MENSAJERIA.md).
