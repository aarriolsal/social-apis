# 0009. Tests en `tests/` con la estructura de `src/`

## Contexto

Los tests estaban mezclados con el código o agrupados por tema, y no se veía qué fichero no
tenía tests.

## Decisión

Cada paquete tiene `tests/` al lado de `src/`, con su misma estructura: `src/<ruta>/<f>.ts` se
prueba en `tests/<ruta>/<f>.test.ts`, y en `<f>.integration.test.ts` si necesita una base, un NATS
o un Garage de prueba. `bun run test:integration` los levanta en contenedores y falla si algún
test se salta; `bun run tests:check` falla si un fichero nuevo no tiene su test. Los componentes
de la web se prueban con Testing Library sobre happy-dom.

## Consecuencias

- Un test que prueba varios ficheros se parte.
- Partir un fichero de código obliga a partir su test.

## Estado

Aceptada (fase D de calidad, `bcc66ea`).
