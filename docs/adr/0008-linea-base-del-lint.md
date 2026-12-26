# 0008. Reglas estrictas con una línea base que solo encoge

## Contexto

Al activar TypeScript estricto y un lint exigente sobre código que ya existía, había cientos de
avisos. Arreglarlos todos de golpe era inviable, y dejar las reglas apagadas no impedía empeorar.

## Decisión

Las reglas se activan para todos y los ficheros que ya las incumplían se excusan uno a uno, por
nombre, al final de `.oxlintrc.json`. Esa lista solo encoge: `bun run lint:baseline` quita los
que ya cumplen y la CI falla si alguno sigue en ella sin necesidad. Nunca se añade un fichero; si
una regla no encaja, se cambia en la configuración para todos y con su motivo. Lo mismo vale para
los ficheros sin test (`scripts/untested.json`) y para la cobertura mínima
(`scripts/coverage.json`), que solo sube.

## Consecuencias

- El código nuevo cumple desde el primer día; el viejo mejora cuando se toca.
- Partir un fichero no puede llevarse sus excepciones: lo nuevo tiene que cumplir.

## Estado

Aceptada (fases A y D de calidad, `df60cfa` y `bcc66ea`).
