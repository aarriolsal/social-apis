# Frontend (`apps/web`)

React 19 + react-router + Vite, en TypeScript. Sin librerías de estado ni de estilos: los
datos se piden con un hook propio (`useApi`) y el CSS es CSS normal con variables.

## Estructura

```
src/
  main.tsx            Entrada: estilos comunes y <App />
  app/                El armazón, construido a partir del registro de redes
    App.tsx             Rutas: las de la app (/perfil…) y, por cada red, /<id> y las suyas
    Layout.tsx          Menú lateral (General, Redes, Próximamente y abajo el usuario actual), barra superior (pestañas + buscador)
    NetworkLayout.tsx   Pestañas de una red; ancho completo en sus pestañas, columna de lectura en lo demás
    HomeTabs.tsx        Pestañas del inicio en la barra superior (cuando se sigue algo)
  pages/              Páginas que no son de una red
    Home.tsx            Inicio: Siguiendo (si se sigue algo) · Explorar · Tendencias · Directos · Redes
    HomeExplore.tsx     Explorar: lo que cada red da para descubrir (useExplore), mezclado
    HomeTrends.tsx      Tendencias (Hoy / Esta semana / Este mes) de todas las redes, con sus filtros
    HomeLive.tsx        Directos en emisión de todas las redes
    Network.tsx         Inicio de cualquier red (el mismo componente para todas)
    NetworkProfile.tsx  Perfil de cualquier red (/<red>/@nombre): cabecera y pestañas, en rejilla (tipo media) o lista (tipo text)
    ProfileHeader.tsx   La cabecera de un perfil, igual en todas las redes: nombre, bio, datos, cifras, temas, seguir y verlo en la red
    NetworkPost.tsx     Post de cualquier red: su foto o vídeo grande (media) o la conversación (text), comentarios o respuestas al lado y más debajo
    PostFacts.tsx       De un post: dónde, su sonido, sus temas, quién sale y sus archivos (PostFacts), y sus cifras (PostMetrics)
    Search.tsx          Las búsquedas: la general (/search, filtro Todas / cada red) y la de cada red (/<red>/search), con pestañas Destacados, Recientes, Perfiles, Multimedia
    SearchResults.tsx   Lo de la pestaña actual (perfiles o publicaciones), de una red o de todas mezcladas
    Profile.tsx         «Perfil» (la tarjeta del usuario, abajo del menú), por pestañas: resumen, seguidos, historial (filtro por red), cuentas y ajustes;
                        el usuario (nombre, @usuario y rol) sale de `/api/me` (`lib/user.ts`), el de la sesión
    SignIn.tsx          La página de entrada (antes de la app, `app/SignInApp.tsx`, que `main.tsx` carga sin sesión): contraseña, segundo paso (código o de recuperación),
                        y para un administrador sin segundo factor, configurarlo (TotpSetup.tsx: el QR, el código y los códigos de recuperación)
    ResetPassword.tsx   /reset#<token>: elegir la contraseña con el enlace de un administrador (el token sale de la barra al leerlo)
    ProfileSecurity.tsx «Seguridad» de los ajustes: contraseña, segundo factor (opcional salvo para administradores), «Tus sesiones», emparejar la extensión y cerrar sesión (`lib/session.ts`; la sesión es una cookie HttpOnly que la web nunca ve);
                        sus diálogos de contraseña en ProfileSecurityDialogs.tsx, sesiones y extensiones en ProfileSessions.tsx
    ProfileSettings.tsx «Ajustes»: tema (claro, oscuro o del sistema), idioma, menú, vídeos (`lib/preferences.ts`) y privacidad y datos (pausar el historial, exportar mis datos en JSON, borrar el historial, dejar de seguir todo)
    Admin.tsx           «Administración» (/admin, se carga aparte; su enlace va al pie del menú), con las pestañas que permite el rol:
                        resumen (AdminOverview.tsx: el estado de cada servicio según el vigilante y su actividad, refrescado cada 10 s con `useLiveApi`), redes (AdminNetworks.tsx: activar o desactivar redes y endpoints),
                        recolección (AdminCollection.tsx: pausa y ajustes, el formulario de CollectSettings.tsx),
                        base de datos (AdminDatabase.tsx: tablas y mantenimiento; AdminDanger.tsx: borrados con copia previa; AdminBackups.tsx: copias de seguridad; AdminMedia.tsx: fotos y vídeos del archivo),
                        usuarios (AdminUsers.tsx y AdminUser.tsx, ?user=<id>: crear, editar, rol, desactivar, borrar (cómo entra, en AdminUserAccess.tsx), y ver sus
                        seguidos, historial, ajustes y cuentas, gestionadas con `NetworkAccounts` sobre la ruta del panel),
                        roles (AdminRoles.tsx y AdminRole.tsx, ?role=<id>: crear, elegir sus permisos por grupos (AdminRolePermissions.tsx: redes y cada grupo), borrar;
                        los textos de cada permiso en `permissions.*` de los locales, sus reglas en `lib/roleRules.ts`)
                        y auditoría (AdminAudit.tsx); la API está en `lib/admin.ts`
    ProfileAccounts.tsx Sus cuentas de las redes: conectar, comprobar y desconectar (y el login remoto)
    PasteSession.tsx    Diálogo «Pegar sesión»: conectar con las cookies del propio navegador
    BrowserExtension.tsx La extensión que envía la sesión con un clic: descarga e instalación
    Archive.tsx         Archivo: buscador, filtros en un diálogo (ArchiveFilters.tsx: red, origen, hashtags con o/y, fechas…; en la URL según archiveParams.ts) y resultados
    ArchiveProfile.tsx  Lo guardado de un perfil y cómo cambiaron sus cifras
    Collect.tsx         «Recolección»: lo encontrado hoy, «Qué se recoge» (temas, seguidos, otras recolecciones e
                        índices de las redes que los tengan), «Actividad» y los ajustes en un diálogo
    CollectTopic.tsx    Un tema (/recoleccion/temas/:q): cifras, publicadas por día, quién más publica y sus posts
    Collect*.tsx        Cada parte (lo que se puede recoger sale de /api/jobs/collectors y /api/jobs/topics: sin redes a mano);
                        CollectScheduleFields.tsx, los campos de una recolección nueva o un tema (opciones, parámetros, cada cuánto)
    Explorer.tsx        Explorador de la API (catálogo de cada red): pestañas por red y búsqueda en todas; a la izquierda los endpoints por grupo, a la derecha sus datos como formulario, la URL, y la respuesta o el código (curl, JavaScript, Python)
    ExplorerResponse.tsx Lo que respondió (estado, tiempo, tamaño, el JSON) o el código para pedirlo; ExplorerPath.tsx, la ruta con sus :params;
                        ExplorerNav.tsx, las pestañas de redes y la lista de endpoints por grupo
    Stats.tsx           «Estadísticas» (/estadisticas, se carga aparte): todas las gráficas, con periodo y red arriba (seguidores y
                        posts que crecen en StatsGrowth.tsx; color y nombre de cada red en statsSeries.ts)
  networks/           Una carpeta por red y el registro
    index.ts            Registro: la lista de redes y funciones para consultarla
    types.ts            El contrato: NetworkDefinition (qué describe una red, su tipo media/text, su perfil y su post)
    upcoming.ts         Redes «Próximamente»: nombre, color y qué ofrecerán (menú e inicio, sin enlace)
    homeTabs.ts         Qué pestañas tiene el inicio (Tendencias/Directos solo si alguna red los da)
    globalSearch.ts     El buscador de todas las redes a la vez (sugerencias agrupadas por red)
    globalSource.ts     Crea una vez cada buscador (general y de cada red) y de qué redes enseña las búsquedas recientes al abrirlo vacío
    archive.ts          El Archivo (/api/content): sus búsquedas y sus posts como FeedEntry
    <red>/index.tsx     La definición de la red
    <red>/pages.ts      Qué enseñan su perfil y sus posts (defineProfile, definePost)
    <red>/…             Sus otras páginas, su api.ts, links.ts, feed.ts, searchAdapter.ts, styles.css
  components/         Componentes sin red concreta: listas, pestañas, estados, buscador…
    charts/Charts.tsx   Gráficas (Recharts): tarjeta con «Ver tabla», columnas, líneas, barras, mapa de calor, minigráficas
    MediaGallery.tsx    Fotos y vídeos de cualquier post: mosaico (1, 2, o 3+ con «+N») y visor al pulsar
    Choice.tsx          Elegir opciones: SingleSelect (una, tipo radio) y MultiSelect (varias), con buscador
    FilterTabs.tsx      Diálogo de filtros con pestañas (FilterTabsDialog), GroupChoice, FilterButton, FilterPill y GroupPills
    Checkbox.tsx        Checkbox y Radio propios (el input real oculto bajo una caja dibujada)
    Switch.tsx          Interruptor de encendido y apagado (`role="switch"`), para activar y desactivar
    Dialog.tsx          Diálogos propios (Dialog y ConfirmDialog): nunca window.alert/confirm/prompt (size wide y flush para pestañas)
    CopyButton.tsx      Copia un texto al portapapeles y lo dice un momento
    ReauthDialog.tsx    Pide la contraseña (y el código) cuando la API responde `reauth_required`; `apiSend` espera y repite la petición (`lib/reauth.ts`). Va en el `Layout`
    Lightbox.tsx        Visor a pantalla completa: pasar (flechas, teclado, deslizar), contador, Descargar, ✕ y el post a la derecha
    VideoPlayer.tsx     Reproductor propio: play en el centro, se reproduce en el post; posición, tiempo, sonido, pantalla completa; en los posts (playInView) se reproduce sin sonido al verse, el primer clic le da sonido
    PlayerProgress.tsx  Su barra de posición: tiempo, lo cargado, adónde lleva un clic y la duración (o «en directo»)
    playerButtons.ts    Sus botones además de play: sonido, subtítulos, descargar, ver en grande y pantalla completa
    PlayerControls.tsx  Sus controles: la posición con el tiempo y la duración en su fila (al pasar el ratón, el tiempo de ese punto) y debajo los botones (`PlayerControl`, cada uno `important` o no); los no importantes pasan solos al menú «⋯» cuando no caben (`lib/playerControls.ts`)
                        (también directos HLS, y vídeos cuya dirección se pide al pulsar play: `load` en GalleryItem)
    LoadMore.tsx        Final de una lista que sigue sola: al acercarse, carga la siguiente página; sin más, no enseña nada
    PostLayout.tsx      Página de un post en todas las redes: post | comentarios (columna fija con scroll propio) y debajo más de la cuenta
    ProfileLinks.tsx    Enlaces de un perfil: el primero y «+N», con todos en un diálogo
    library/            Seguidos, historial y la línea de tiempo «Siguiendo» (mezcla de redes); PagedFeed: una lista de
                        posts que llega por páginas (cargando, errores, vacío); FeedFilters y NetworkChoice: los
                        filtros comunes; PostExtras: enlace con
                        su imagen y título, post citado, el post al que responde, encuestas y adjuntos;
                        FeedPost: un post de cualquier red; EntryGrid: posts por sus miniaturas;
                        PagedEntries: posts por páginas en rejilla o lista (EntryList); CommentList:
                        comentarios de cualquier red, por páginas
  lib/                Lógica sin interfaz
    api.ts              apiGet (caché y peticiones compartidas), apiSend, useApi (y useLiveApi: la pide de nuevo cada N s sin parpadeo); los errores (`ApiError`) traen su mensaje traducido y el del servidor en `detail`
    sources.ts          Source / useSources / usePagedSources / interleave: listas de varias redes a la vez
    useUpdateParams.ts  Cambiar parámetros de la URL sin perder los demás (filtros, pestañas)
    periods.ts          Los periodos de las tendencias (Hoy, Esta semana, Este mes) y desde qué día cuenta cada uno
    morePages.ts        useMorePages: las páginas siguientes de una lista con next_cursor
    pagedFeed.ts        usePagedFeed: los posts de una FeedSource, página a página
    accounts.ts         useAccounts, useConnected(red)
    feed.ts             FeedEntry (publicación de cualquier red), GalleryItem (una foto o vídeo) y useFeed («Siguiendo»)
    icons.ts            Los trazos de los iconos y sus nombres (IconName); los dibuja components/Icons.tsx
    filters.ts          Filtros en la URL: las redes (?redes=, todos los diálogos) y los de una lista de publicaciones
                        (periodo, tipo; useFeedFilter)
    library.ts          Seguidos e historial (en la base de datos, o en localStorage sin ella)
    me.ts               Quién usa la app y si hay base de datos (`/api/me`, una sola petición)
    access.ts           Qué permite el rol del usuario (`may()`), cargado antes de montar la app: menú, rutas (`app/Allowed.tsx`), redes y pestañas
                        dejan fuera lo que no puede usar (el servidor lo comprueba igual, `apps/api/src/access.ts`)
    config.ts           Lo que un administrador desactivó (`/api/config`): se carga antes de montar la app; las redes desactivadas salen de `NETWORKS`
    mediaCopies.ts      Una foto o vídeo cuyo enlace de la red falla se pide al archivo (`/api/media?url=`): un solo listener para toda la app, si `/api/config` dice `media_copies`
    preferences.ts      Las preferencias del usuario (tema, idioma, menú, vídeos): en el navegador para aplicarlas al cargar y en `/api/me/settings` para que le sigan a cualquier navegador
    useSubtitles.ts     Los subtítulos de un vídeo: se piden al empezar, el último idioma elegido y la línea de ahora
    playerTime.ts       El tiempo de un vídeo como lo enseñan los reproductores (0:07, 1:02:09)
    videoPlayback.ts    Lo que hace el reproductor con su vídeo (usePlayer): pedir el directo, pantalla completa, reproducir al verse, una sola voz a la vez
    explorer.ts         Las piezas del explorador: la ruta para probar un endpoint, los tamaños y el código para pedirlo
    charts.ts           Colores de las series (--series-N, orden fijo), formato de días y números
    unread.ts           Lo nuevo de los seguidos desde la última vez (/api/library/unread): insignias y «Nuevo»
    search.ts           Tipos de los buscadores (SearchAdapter, Suggestion)
    useSuggestions.ts   Lo que lista un buscador: las últimas búsquedas si está vacío y las sugerencias de lo escrito
    format.ts           Números, fechas y tiempos relativos en el idioma de la app
    i18n.ts             El idioma (español o inglés): `t()` con los textos de `locales/<idioma>.json`; cambiarlo recarga la página (muchos textos se crean al cargar los módulos)
    serverText.ts       Los textos que vienen del servidor (catálogo, recolectores, índices) en el idioma de la app, con `locales/server.en.json`
    useTab.ts           Pestañas guardadas en la URL (?tab=)
  styles/             CSS común, en orden de carga: base, components, app, pages
public/networks/      Icono de cada red (<id>.png)
```

### Dependencias entre carpetas

```
app ─▶ pages ─▶ networks ─▶ components, lib
                    ▲
components/library ─┘ (solo networks/registry.ts, para buscar la red de un elemento)
```

- `components/` y `lib/` no saben qué redes hay (salvo `components/library`, que muestra
  elementos de cualquier red y pregunta al registro por su icono, sus enlaces o su «Siguiendo»).
- Una red no importa de otra red ni de `pages/` o `app/`.
- Nada fuera de `networks/<red>/` conoce las rutas de su API ni sus enlaces.

## El registro de redes

`networks/index.ts` registra las definiciones (`networks/<red>/index.tsx`) en
`networks/registry.ts` y exporta `NETWORKS`: esas definiciones con `path` (`/<id>`) y `apiBase`
(`/api/<id>`) añadidos. El registro no importa ninguna red: `components/library` busca en él la
red de un elemento (`networkById`) cuando se pinta, sin depender de las redes, y así ningún
import da la vuelta (red → `components/library` → lista de redes → red; el lint lo comprueba con
`import/no-cycle`). Las páginas importan de `networks/index.ts`. Todo lo que es común a las
redes sale de ahí:

| Parte de la app                  | Campo de la definición                                                   |
| -------------------------------- | ------------------------------------------------------------------------ |
| Menú, pestañas, colores          | `name`, `color`, `sections`                                              |
| Rutas                            | `routes` (más su inicio, su perfil y `post.route`, que pone `App.tsx`)   |
| Perfil y página de un post       | `type` (`media`/`text`), `grid`, `profile`, `post`                       |
| Inicio de la red                 | `examples`                                                               |
| Buscadores                       | `search`                                                                 |
| «Siguiendo»                      | `feed`                                                                   |
| Búsqueda general                 | `find.profiles`, `find.posts`, `find.postsLabel`, `find.accountGroup`    |
| Tendencias y Directos del inicio | `trends` (y `trendFilters`: sus filtros en el diálogo «Filtrar»), `live` |
| Cuentas                          | `account`                                                                |
| Enlaces en los textos            | `textLinks`                                                              |

Ver [ADDING_A_NETWORK.md](ADDING_A_NETWORK.md) para añadir una.

## Datos

- **`useApi<T>(path)`**: carga una ruta y da `{ status: 'idle' | 'loading' | 'error' | 'success' }`.
  Con `path = null` no carga nada. Las respuestas buenas se guardan durante la sesión; dos
  componentes que piden lo mismo a la vez comparten la petición.
- **`Source<T>` y `useSources`** (`lib/sources.ts`): para listas que vienen de varias redes.
  Cada red dice de qué ruta sale su lista y cómo leerla (`source(path, read)`), o que no
  puede dar nada (`{ unavailable }`), o que aún no lo sabe (`null`). `useSources` las carga a
  la vez e `interleave` las mezcla de una en una. Una fuente con `next` (la ruta de la página siguiente)
  sigue página a página con `usePagedSources` y `LoadMore`; `uniqueEntries` quita repetidos.
- **`FeedEntry`** (`lib/feed.ts`): una publicación de cualquier red (autor, texto, fecha,
  fotos y vídeos, contadores, comentarios bajo demanda). Cada red tiene su `<red>Entry(post)`
  en `feed.ts`. Así se pintan igual «Siguiendo», las tendencias y la búsqueda (`FeedPost`).
- **Seguidos e historial** (`lib/library.ts`): en la base de datos del servidor
  (`/api/library`), con una copia en memoria: los cambios se ven al momento y se envían
  después (si fallan, se recarga del servidor). La primera vez importa lo que el navegador tenía
  en `localStorage`. Sin base de datos, en `localStorage` por red (`social-apis:<red>:favorites`
  / `:history`). Las páginas registran visitas con `useRecordVisit` y siguen con `FollowButton`.
  Las búsquedas también (las de cada red y la general, con la red `ALL_NETWORKS`), con la
  cuenta con que se hicieron (`account`), que el historial enseña a la izquierda del logo.

## Estilos

CSS sin preprocesador, con variables en `styles/base.css` (colores claros y oscuros con
`:root[data-theme='dark']`: el tema lo elige el usuario en Perfil → Ajustes, o el del sistema; `index.html` lo pone antes de pintar para que no parpadee), radios, anchos). Orden de carga: `base` → `components` → `app` →
`pages` → `networks/<red>/styles.css` (cada definición importa el suyo). Una clase va en el
fichero de quien la usa: si solo la usa una red, en el de esa red. El color de la red actual
está en `--network`.

## Convenciones

- Textos de la interfaz en español; comentarios y nombres en inglés.
- Componentes como funciones flecha exportadas por nombre; un fichero de componentes solo
  exporta componentes (lo pide el lint por el refresco rápido de Vite).
- Pestañas en la URL con `useTab` para poder compartir y recargar una vista.
- Cada página enseña con `JsonLinks` las rutas de la API de las que sale.
- Fotos y vídeos de una publicación, siempre con `MediaGallery` (nunca `<img>`/`<video>` sueltos):
  así todos los posts tienen el mismo mosaico, visor y reproductor. Descargar pasa por
  `/api/download` (solo servidores de imágenes de las redes) cuando el archivo es de otra web.
  Pásale `aside={<FeedPost entry={<red>Entry(post)} aside />}`: el visor enseña a la derecha
  el post con sus comentarios (como X; no en pantallas estrechas). El reproductor lleva
  Descargar y «Ver en grande» (abre el visor) junto a pantalla completa. Los comentarios
  (`FeedEntry.loadComments`) pueden venir por páginas (`CommentPage`, con «Cargar más»); los
  de un post guardado salen de `NetworkDefinition.comments`.
- Listas de posts (`FeedTimeline`): a la izquierda las cuentas que salen (`ShownAccounts`, 5 y
  «Mostrar más», en orden de aparición para que lo que carga al bajar vaya al final), con
  «Seguir» en las que no se siguen; a la derecha los posts.
- Un post en una lista se abre al pulsarlo (`useOpenOnClick` de `lib/openOnClick.ts`, sin botón
  «Abrir»); enlaces, botones, fotos y vídeos de dentro siguen haciendo lo suyo. La cuenta
  (foto y nombre) abre su perfil. Contadores extra de cada red en `FeedEntry.extra`.
- Listas por páginas: siempre `LoadMore` (nada de botones «Cargar más»). Con `onlyAfterScroll`
  cada página espera a que el usuario baje (para no encadenar peticiones a la red).
- Comprobar: `bun run check` (formato, lint, tipos, tests y build). Las capas
  (`app → pages → networks → components, lib`, una red no importa de otra) las comprueba el lint.
- Perfiles y posts de las redes: las páginas comunes de su tipo (`NetworkProfile`, `NetworkPost`); una
  red no escribe las suyas, rellena `profile` y `post` (ver ADDING_A_NETWORK.md). Lo nuevo que una red
  sepa de un post va a `FeedEntry` (y su dibujo a `FeedPost`), así lo tienen todas las listas.
- Páginas de un post: siempre `PostLayout` (post, `comments` con su orden o filtros arriba, `more` con más
  de la cuenta). `LoadMore` dentro de una caja con scroll propio mide contra ella (`data-scroll-root`).

## Gráficas

Solo en «Estadísticas» (el resto de páginas da cifras, no gráficas). Con Recharts, en
`components/charts/Charts.tsx`, que no conoce las redes. Reglas:

- Colores de las series: `--series-1…8` de `base.css` (validados para daltonismo en los dos
  temas), en orden fijo y nunca repetidos. Cada red tiene siempre el mismo (su posición en
  `NETWORKS`): si un filtro quita redes, las demás no cambian de color.
- Un solo eje por gráfica. Si las magnitudes son muy distintas (p. ej. los seguidores de cada
  perfil), una gráfica pequeña para cada uno.
- Marcas finas: columnas de 24 px como mucho, redondeadas solo en la punta; líneas de 2 px;
  rejilla y ejes en líneas finas continuas (`--chart-grid`, `--chart-axis`).
- Los textos van en los colores de texto, nunca en el de la serie. Cada gráfica tiene leyenda
  si hay más de una serie, un tooltip con el valor y «Ver tabla» con los mismos datos.

## Tests

En `apps/web/tests/`, con la misma estructura que `src/`. La lógica (`lib/`) se prueba como
cualquier módulo; los componentes, con Testing Library sobre happy-dom:

```tsx
import { withDom } from '../dom'

const load = withDom(async () => ({ ...(await import('../../src/components/Dialog')), ...(await import('@testing-library/react')) }))

test('…', () => {
  const { Dialog, render, within, cleanup } = load()
  const screen = within(document.body)
  render(
    <Dialog open title="Hola" onClose={() => {}}>
      …
    </Dialog>,
  )
  expect(screen.getByRole('heading', { name: 'Hola' })).toBeTruthy()
  cleanup()
})
```

`withDom` pone una página (happy-dom) solo mientras corren los tests de ese fichero, porque los
del servidor comparten el proceso y no deben verla. Lo que la necesita (los componentes, y
`lib/i18n.ts`, que lee el idioma de la página) se importa después. Se consulta con
`within(document.body)` y no con `screen`: `screen` se queda con la página del primer fichero
que lo importó. Los temporizadores siguen siendo los de Bun: React se queda con los que encuentra
al cargarse, y los de happy-dom se paran al cerrar la página de un fichero. Las páginas se prueban
con `tests/pages/answers.ts` (qué responde cada ruta de la API) y `tests/pages/networks.ts` (dos
redes registradas, sin cargar las de verdad).
