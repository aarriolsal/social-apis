# Propuesta: buscar en Telegram sin decir el canal

Estado: **B (índice propio) hecha** (23-12-2026) dentro de la fase 3 de la base de datos: ver
«Trabajos en segundo plano» en el README. A, C y D siguen como propuesta.

## El problema

Sin cuenta, Telegram solo deja buscar **dentro de un canal** (`t.me/s/<canal>?q=`) y comprobar
si existe un **@nombre exacto**. Por eso hoy, para encontrar algo, hay que saber antes en qué
canal está, y la búsqueda general solo encuentra un canal si se escribe su nombre tal cual.

Para buscar «en todo Telegram» hay cuatro caminos, de más fácil a más completo. No son
excluyentes.

|     | Solución                        | Qué encuentra                                                                                                                          | Necesita                                          | Esfuerzo      |
| --- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------- |
| A   | Buscar a la vez en tus canales  | Mensajes de los canales que sigues o has visitado                                                                                      | Nada                                              | Pequeño       |
| B   | **Índice propio** (recomendada) | Mensajes y canales de miles de canales públicos, con filtros                                                                           | Disco en el servidor (~1 GB)                      | Medio         |
| C   | API oficial con tu cuenta       | Canales por nombre parecido, publicaciones de todos los canales públicos (por #etiqueta; por texto con cupo diario), canales similares | Cuenta de Telegram, restringir el acceso a la app | Grande        |
| D   | Servicios externos              | Lo que tengan indexado (TGStat, buscadores web)                                                                                        | Clave y pago; las búsquedas salen a un tercero    | Pequeño-medio |

## A. Buscar a la vez en tus canales (rápida)

- Un endpoint `GET /api/telegram/search?q=&channels=a,b,c` que busca en varios canales en
  paralelo (de 3 en 3, con la caché de siempre) y mezcla los resultados por fecha.
- La web le pasa los canales que sigues y los de tu historial. Así, en la búsqueda general
  Telegram deja de decir «solo dentro de un canal» y da mensajes.
- Además, al buscar perfiles, probar variantes del texto como @nombre: `palabra`,
  `palabranews`, `palabra_news`, `palabra_official`… Así aparecen canales cuyo @nombre se
  parece a lo buscado, no solo el exacto.

Límite: solo busca donde ya conoces. Con muchos canales seguidos es más lento, porque hace una
petición por canal.

## B. Índice propio de canales públicos (recomendada)

El servidor va leyendo poco a poco las vistas públicas de muchos canales (lo mismo que ya hace
la API, solo que de forma continua). Guarda los mensajes en una base de datos local con
búsqueda de texto completo. Luego se busca en esa base, no en Telegram: es instantáneo y no
hace falta saber el canal.

**Cómo funcionaría:**

- **Base de datos:** SQLite con FTS5, que ya viene con Bun (`bun:sqlite`); no hace falta
  instalar nada. Una tabla de canales (ficha, idioma, suscriptores, última lectura) y otra de
  mensajes con su índice de texto.
- **Qué canales se leen:**
  1. Los que sigues en la app.
  2. Una lista de partida por temas e idiomas, editable desde la web.
  3. Los que se van descubriendo en los propios mensajes: menciones `@canal`, enlaces `t.me/…`
     y reenvíos (unos 109 de cada 196 mensajes de la prueba llevan enlaces). Con filtros para no
     crecer sin control: un mínimo de suscriptores, idiomas elegidos y un máximo de canales.
- **Ritmo:** una página cada 2-3 s (unas 1.500 por hora). Telegram limita por IP, y si limita,
  el lector espera. Cada canal nuevo se lee hacia atrás unas pocas páginas (unos 100
  mensajes). Después solo se piden los nuevos (`?after=`), más a menudo en los canales que
  publican mucho.
- **Tamaño:** 500 canales con 1.000 mensajes cada uno son unos 500.000 mensajes, menos de 1 GB
  con el índice.

**Qué se gana al buscar:**

- Mensajes de todos los canales indexados sin decir cuál, ordenados por relevancia (BM25) o por
  fecha.
- Búsquedas más precisas, con la sintaxis de FTS5: `"frase exacta"`, `a OR b`, `-palabra`,
  prefijos (`elecc*`), `#etiqueta`.
- Filtros por fecha, canal, idioma, con foto o vídeo, o un mínimo de visualizaciones.
- Canales por título o descripción, no solo por @nombre exacto. Así, la columna «Perfiles» de
  la búsqueda general encuentra canales por lo que tratan.
- Se puede quitar lo repetido: un mismo mensaje reenviado por varios canales sale una vez.

**En la app:**

- Endpoints `GET /api/telegram/search?q=&from=&to=&lang=&media=&sort=relevance|date`,
  `GET /api/telegram/search/channels?q=` y `GET /api/telegram/index` (estado: canales, mensajes,
  última lectura).
- Pestaña «Buscar» en Telegram con filtros, y Telegram dando mensajes en la búsqueda general.
- Una página «Índice» para ver el estado, añadir canales de partida o quitarlos.
- El lector va en el mismo servidor (la instancia del host o la de Docker; con una basta).

**Límites y cuidado:**

- Solo encuentra lo indexado. Lo que no está indexado aparece cuando el lector llega a ello.
  Llenar el índice al principio lleva unas horas.
- Guarda contenido público de canales: no comentarios ni nada de personas. Se puede vaciar
  desde la página del índice. El ritmo es bajo y fijo, sin rotar IPs ni camuflar nada.

## C. API oficial de Telegram con tu cuenta

Con una cuenta de usuario (la tuya, con login por código en la app, como se cuenta en
[PROPUESTA_MENSAJERIA.md](PROPUESTA_MENSAJERIA.md), fase 3), la API oficial (MTProto) tiene
justo lo que falta:

- `contacts.search`: canales, grupos y bots públicos cuyo nombre o @nombre se parece a lo
  buscado.
- `channels.searchPosts`: búsqueda **global** de publicaciones de canales públicos, también de
  los que no sigues. Por #etiqueta, o por texto completo con un cupo diario gratuito; pasado el
  cupo, cada búsqueda cuesta Estrellas. Telegram la anunció primero para usuarios Premium.
- `channels.getChannelRecommendations`: canales similares a uno, según quién los sigue. Sirve
  también para descubrir canales para el índice de la opción B.

Es la más precisa porque busca Telegram mismo, pero pide:

- `api_id` propio y tu cuenta conectada.
- **Restringir el acceso a la app** antes de conectarla: hoy no tiene login, y con tu cuenta
  conectada cualquiera que llegue al puerto buscaría en tu nombre.
- Respetar sus límites (`FLOOD_WAIT`) y el cupo de búsquedas.

## D. Servicios externos

- **TGStat** indexa millones de canales y tiene una API de búsqueda de publicaciones. Es de pago
  y con registro: la búsqueda gratuita de su web se queda en 20 resultados.
- **Buscadores web** (Brave Search API con `site:t.me/s`): Brave ya no tiene plan gratuito;
  da unos 5 $ de crédito al mes (unas 1.000 búsquedas) y pide tarjeta. La cobertura de Telegram
  es irregular y con días de retraso.

En los dos casos lo que buscas sale a un tercero, y la app pasa a depender de una clave y un
pago.

## Recomendación

1. **Ahora:** A, que es rápida y mejora ya la búsqueda general.
2. **Después:** B, el índice propio, que es lo que de verdad permite «buscar cosas sin decir
   dónde», con filtros y sin depender de nadie. Puede empezar con los canales que sigues y
   una lista de partida, y crecer solo.
3. **Si quieres lo máximo:** C, con tu cuenta, para la búsqueda global de Telegram y los
   canales similares (que además alimentan B). Antes hay que decidir cómo restringir el
   acceso a la app.
4. D solo si no se quiere mantener un índice propio y se acepta pagar.
