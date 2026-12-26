# 0001. Sin navegadores: solo peticiones HTTP directas

## Contexto

Leer datos de redes sin API oficial suele resolverse con un navegador automatizado (Playwright,
Puppeteer, Chrome sin pantalla). Es pesado, lento, frágil y se parece demasiado a falsear la
identidad del cliente.

## Decisión

La app no abre ningún navegador ni delega en otro proceso que lo haga, para nada: leer datos,
firmar peticiones, iniciar sesión o comprobar cuentas. Todo son peticiones HTTP directas a los
endpoints que usa la web de cada red, con o sin la sesión que el usuario envía él mismo. Si un
dato solo se consigue con un navegador (una firma que no se puede reproducir), se deja sin hacer
y se documenta en el README de la red.

## Consecuencias

- Algunas funciones de algunas redes no existen; su README dice cuáles y por qué.
- Las imágenes son ligeras (sin Chrome) y cada petición es barata y rastreable.
- Un navegador sin pantalla solo se usa en pruebas, para mirar la propia web de la app.

## Estado

Aceptada.
