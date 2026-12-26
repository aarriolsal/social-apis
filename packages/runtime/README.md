# @social-apis/runtime

Lo que necesita cualquier servicio del servidor al arrancar y mientras funciona, sin depender de
ningún otro paquete:

| Fichero          | Qué                                                                                                                                                                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/env.ts`     | `readConfig`: la configuración del entorno, con tipos y comprobada al arrancar (todos los problemas juntos, sin enseñar nunca un valor). Cada app tiene su `src/config.ts`.                                                                     |
| `src/log.ts`     | `createLogger(servicio)`: una línea por evento, JSON en producción y texto en una terminal (`LOG_FORMAT`, `LOG_LEVEL`; `DEBUG=1` es `debug`). Los campos con nombre de secreto (contraseñas, tokens, cookies, sesiones…) salen como `[hidden]`. |
| `src/request.ts` | El id de la petición (`x-request-id`): la pasarela lo crea, lo pasa a los servicios y va en cada línea de log escrita mientras se responde.                                                                                                     |
| `src/errors.ts`  | `errorMessage`: el mensaje de un error, o lo que se lanzara, como texto.                                                                                                                                                                        |
