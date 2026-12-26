# 0010. Configuración comprobada al arrancar y logs JSON con id de petición

## Contexto

Cada fichero leía `process.env` a su manera y un valor sin sentido fallaba tarde y lejos. Los logs
eran texto libre con `console`: no se podían filtrar ni seguir una petición entre servicios, y
era fácil escribir un secreto sin querer.

## Decisión

`packages/runtime` da a todos los servicios `readConfig` (configuración con tipos que se
comprueba al arrancar y dice todos los problemas juntos, sin enseñar nunca un valor), un logger
de una línea JSON por evento que oculta los campos con nombre de secreto, y el id de cada
petición (`x-request-id`), que la pasarela crea, devuelve y pasa a los servicios. Cada app lee su
entorno solo en su `src/config.ts`; los servicios no usan `console`.

## Consecuencias

- Una configuración mala impide arrancar en lugar de fallar en uso.
- `docker compose logs | grep <id>` sigue una petición por todos los servicios.
- Los programas que se ejecutan a mano mandan su log a stderr y dejan stdout para quien los usa.

## Estado

Aceptada (fase B de calidad, `b67125d`).
