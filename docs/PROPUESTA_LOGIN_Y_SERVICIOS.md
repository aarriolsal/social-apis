# Propuesta: login, servicios comunicados por NATS y almacenamiento en Garage

Estado: **hecha** (aprobada el 25-12-2026). Hechas: fase 0 (este documento), fase 1 (NATS, `service-kit`,
`contracts` y vigilante: ver «El bus (NATS) y el vigilante» en `ARCHITECTURE.md`) y fase 2 (Garage
y copias cifradas: «Copias» y «Almacén» en `ARCHITECTURE.md`, «Copias de seguridad» en el README).
Fase 3 (tokens entre servicios y servicio `auth`): «Tokens entre servicios» en `ARCHITECTURE.md`.
Fase 4 (servicio `users` con su base, eventos con outbox y JetStream): «Usuarios» y «Datos» en
`ARCHITECTURE.md`.
Fase 5 (login: contraseñas, sesiones, TOTP obligatorio para administradores, enlaces de
reseteo, primer administrador): «Iniciar sesión» en `ARCHITECTURE.md`.
Fase 6 (TOTP opcional, «tus sesiones», emparejar la extensión, confirmación para lo peligroso,
cabeceras de seguridad): también en «Iniciar sesión».
Fase 7 (fotos y vídeos del archivo en Garage): «Fotos y vídeos del archivo» en `ARCHITECTURE.md`.
Fase 8 (registro automático y `new-service`): «Servicios de la app» en `ARCHITECTURE.md` y
«Añadir un servicio» en el README. Con ella, **todas las fases están hechas**.
Cambios respecto a lo propuesto en la fase 8: el registro va en el latido (un campo `http`), no
en un mensaje aparte, y solo para los servicios de la app: las redes siguen en
`packages/networks`, porque la web, la recolección y el catálogo necesitan su código. Un
servicio anuncia su puerto y su permiso, no sus rutas una a una: todo `/api/<nombre>` es suyo.
La pasarela no se fía de ninguna dirección del latido: solo de su nombre en la red de Docker.
Sin trazas OpenTelemetry ni logs estructurados con id de petición (no hacían falta todavía).
Cambios respecto a lo propuesto en la fase 7: no hay un servicio `worker` aparte: copia la
recolección de la pasarela (`JOBS_WORKER=1`), así que la clave de la pasarela lee y escribe el
cubo `media`. La web no comprueba antes si el enlace responde: un solo listener pide la copia
cuando una imagen o vídeo falla. Lo que ya había caducado antes de activarlo no se puede
recuperar (no hay de dónde copiarlo); «las imágenes antiguas se ven» vale para lo copiado antes
de caducar. Los ficheros no van cifrados (son públicos en las redes).
Cambios respecto a lo propuesto en la fase 6: el token de la extensión no depende de un permiso
propio (`accounts.connect`): solo abre dos rutas y en ellas sigue mandando el rol del usuario. La
confirmación dura 10 minutos y es de la sesión (no de cada acción). La CSP permite estilos en
línea (`'unsafe-inline'` en `style-src`, que React usa para posiciones y tamaños); los scripts no.
Cambios respecto a lo propuesto en la fase 5: el primer administrador no usa un token de
configuración aparte: el mismo `reset.ts`, en el servidor, le da un enlace de reseteo (y sirve
para un administrador que se quedó fuera). El token entre servicios no lleva `role`, `perms`,
`sid` ni `amr`: los permisos se siguen comprobando en la pasarela, que es quien los aplica. La
pasarela guarda cada sesión 30 s y `auth` publica cuándo cierra las de alguien. La recolección
sigue siendo del usuario por defecto, con peticiones internas que no se pueden hacer desde
fuera. La extensión va con la cookie de la app hasta que se empareje (fase 6).
Cambios respecto a lo propuesto en la fase 4: la pasarela pide a `users` por el bus (no por HTTP);
cada cambio se escribe en una tabla `outbox` en la misma transacción y se manda desde ahí (para
no perder ninguno); por ahora los escucha la pasarela (seguidos, historial y cuentas del borrado);
`user-disabled` va dentro de `user-updated`; las reglas de quién puede pedir cada cambio siguen en
la pasarela.
Cambios respecto a lo propuesto en la fase 3: los servicios piden tokens por el bus y quién pide lo
dice su credencial de NATS (cada uno solo puede publicar en su tema), en vez de un par de claves
por servicio y `private_key_jwt`; las claves públicas también van por el bus, no por HTTP (JWKS);
las claves de firma solo viven en la memoria de `auth` (nunca en disco ni en la base) y cambian al
arrancar y cada día, en vez de cada mes; `role` y `perms` entrarán en el token con la fase 5.
Cambios respecto a lo propuesto en la fase 2: las copias las hace un servicio nuevo, `backup`
(Postgres + Bun + age), en vez de `db-backup`, y la pasarela se las pide por el bus; Garage va
sin API de administración; por ahora solo existe el cubo `backups` (los demás, con la fase que
los use); las claves de age son las post-cuánticas que hace age 1.4; la retención automática
queda en el log del servicio, no en la auditoría (lo hecho desde el panel sí va a la auditoría).
Cambio respecto a lo propuesto en la fase 1: JetStream queda activado en el servidor, pero sus
_streams_ (`EVENTS`, `JOBS`) se crearán con la fase que los use (4), con sus permisos.

## Decisiones

| Tema                  | Decisión                                                                                                                                     |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Bus entre servicios   | **NATS** con JetStream (no Kafka: sobra para un servidor; no RabbitMQ: NATS es más ligero y da credenciales y permisos por servicio)         |
| Altas de usuarios     | **Solo un administrador** crea usuarios; no hay registro abierto                                                                             |
| Contraseña olvidada   | **La resetea un administrador** con un enlace de un solo uso (no hay correo)                                                                 |
| Segundo factor        | **TOTP obligatorio para administradores**, opcional para el resto                                                                            |
| Bases de datos        | **PostgreSQL**, una base y un usuario propios por servicio (`auth`, `users`), en el servidor que ya hay                                      |
| Ficheros pesados      | **Garage** (compatible con S3): copias de la base (cifradas), exportaciones, avatares y, desactivado por defecto, fotos y vídeos del archivo |
| Copias que ya existen | **Se suben a Garage** (cifradas) y, verificada cada subida, se quitan del volumen local                                                      |

Lo que no cambia: las sesiones de las cuentas de las redes siguen en `DATA_DIR`, nunca en la
base de datos, en Garage ni en el bus. Nada de navegadores en la app.

## Cómo queda

```
 navegador ──cookie de sesión──▶ gateway (BFF) ──token de acceso corto──▶ servicios de las redes
                                   │    ▲                                  (threads, x, tiktok…)
                 canjea la sesión  │    │ claves públicas (JWKS)
                                   ▼    │
                              auth-service ──── Postgres: social_apis_auth
                                   │
                              users-service ─── Postgres: social_apis_users
                                   │
  ══════════════════ NATS (eventos, latidos, registro, trabajos) ══════════════════
        ▲              ▲              ▲              ▲               ▲
    watchdog        worker      servicios redes    gateway        backup ──▶ Garage (S3)
```

- **HTTP** para las peticiones (respuestas de las redes, descargas): son grandes y van en
  directo. Entre servicios, siempre con un token firmado.
- **NATS** para coordinar: eventos (`un usuario se borró`), latidos, registro de servicios y
  trabajos. Lo que no se puede perder va en JetStream.

## 1. NATS

- Un contenedor `nats` (con JetStream y su volumen), solo en la red interna de compose.
- **Cada servicio tiene su credencial** (cuenta y usuario NATS con NKey) y **permisos por tema**:
  publica solo lo suyo y se suscribe solo a lo que necesita. La configuración de permisos vive en
  el repo; las semillas (NKeys) son _Docker secrets_.
- **Temas** (versionados; los esquemas, en `@social-apis/contracts`):

  | Tema                       | Qué                                                                                              | Quién publica     |
  | -------------------------- | ------------------------------------------------------------------------------------------------ | ----------------- |
  | `svc.<servicio>.heartbeat` | Latido cada 10 s: versión, arranque, carga, estado                                               | Cada servicio     |
  | `svc.<servicio>.register`  | Al arrancar: sus rutas, su catálogo y los permisos que necesita                                  | Cada servicio     |
  | `evt.<dominio>.<hecho>.v1` | Hechos: `evt.users.user-deleted.v1`, `evt.users.role-changed.v1`, `evt.auth.session-revoked.v1`… | El dueño del dato |
  | `rpc.<servicio>.<acción>`  | Petición-respuesta interna pequeña (estado del watchdog…)                                        | —                 |
  | `jobs.<red>.*`             | Trabajos de recolección (cola de trabajo de JetStream)                                           | El worker         |

- **Streams de JetStream:** `EVENTS` (`evt.>`, se guardan 7 días: un servicio parado se pone al
  día al volver) y `JOBS` (`jobs.>`, cola: cada trabajo lo hace uno).

## 2. Identidad: usuarios y servicios

### Sesión del navegador (patrón BFF)

- El navegador solo tiene una cookie **`HttpOnly`, `Secure`, `SameSite=Strict`** con un
  identificador opaco (256 bits aleatorios). El JavaScript de la web nunca ve un token: un XSS no
  puede robar la sesión.
- En la base de auth se guarda **su hash** (SHA-256), nunca el valor. Caduca por inactividad
  (24 h) y en todo caso a los 30 días (7 para administradores). Se puede cerrar desde el perfil
  («cerrar las demás sesiones») y un administrador puede cerrar las de cualquiera.
- `Secure` funciona en `http://localhost`; para entrar desde otra máquina hará falta HTTPS (un
  proxy como Caddy delante del gateway). Queda anotado como requisito para usarlo fuera de este
  equipo.
- Se mantiene la comprobación de `Origin` en todo lo que cambia algo.

### Tokens de acceso (gateway → servicios)

- El gateway **canjea la sesión** en auth-service por un token de acceso **JWT firmado con
  Ed25519**, de **5 minutos**, con `aud` del servicio al que va. Lo guarda mientras vale (no
  pregunta a auth en cada petición).
- Contenido: `iss`, `sub` (usuario), `aud`, `sid` (sesión), `role`, `perms`, `amr`
  (`pwd`, `otp`), `iat`, `exp`, `jti`.
- **Los servicios lo verifican solos** con las claves públicas de auth (JWKS, con `kid`; las
  claves rotan cada mes y la anterior sigue valiendo hasta que caducan sus tokens).
- Si se cierra una sesión o cambia un rol, auth publica el evento y los gateways tiran lo que
  tenían guardado de ella al momento.
- Esto **sustituye a la cabecera `x-social-apis-user`**, que hoy los servicios se creen sin
  comprobar.

### Servicios y worker

- Cada servicio tiene **su par de claves Ed25519** (la privada, _Docker secret_; la pública,
  registrada en auth). Para hablar con otro pide un token corto firmando una aserción con su
  clave (_client credentials_ con `private_key_jwt`). Sin contraseñas compartidas.
- El worker deja de ir «como el usuario por defecto»: tiene su identidad de servicio y sus
  permisos (`jobs`), y las cuentas que usa son las de quien lo configuró, explícitamente.

### Extensión del navegador

- Se **empareja** desde el perfil con un código de un solo uso (caduca en 10 minutos). Recibe un
  token que solo sirve para enviar la sesión de una red de ese usuario (`accounts.connect`), que
  se puede revocar desde el perfil.

## 3. auth-service

Dueño de las **credenciales y las sesiones**. Base `social_apis_auth` (usuario propio):

| Tabla            | Qué                                                                                                         |
| ---------------- | ----------------------------------------------------------------------------------------------------------- |
| `credentials`    | Usuario, hash Argon2id de la contraseña (`Bun.password`), fecha de cambio                                   |
| `totp`           | Secreto TOTP **cifrado** (AES-256-GCM, clave en _secret_), confirmado o no                                  |
| `recovery_codes` | 10 códigos de recuperación, cada uno con su hash, de un solo uso                                            |
| `sessions`       | Hash del identificador, usuario, creada, último uso, caduca, IP y navegador (para «tus sesiones»), revocada |
| `reset_tokens`   | Hash del enlace de reseteo, usuario, quién lo creó, caduca (24 h), usado                                    |
| `login_attempts` | Intentos por usuario e IP, para limitar                                                                     |
| `service_keys`   | Claves públicas de cada servicio                                                                            |
| `signing_keys`   | Claves de firma (la privada cifrada), su `kid` y sus fechas                                                 |

- **Login:** usuario y contraseña → si tiene TOTP (o es administrador), segundo paso con el
  código. Un administrador sin TOTP configurado **tiene que configurarlo** antes de hacer nada.
- **Contraseñas:** mínimo 12 caracteres, sin reglas de «mayúscula y símbolo» (NIST 800-63B),
  comparadas con una lista de contraseñas comunes; Argon2id.
- **Límites:** 5 fallos por usuario en 15 minutos → espera creciente; 20 intentos por minuto por
  IP. El mismo mensaje tanto si el usuario existe como si no.
- **Reseteo por un administrador:** genera un enlace de un solo uso (se ve una vez, caduca en
  24 h); al usarlo se elige contraseña nueva y se cierran todas las sesiones de ese usuario. Un
  administrador también puede quitar el TOTP de alguien (queda en la auditoría).
- **Confirmar para lo peligroso:** borrar en la base de datos, cambiar roles o resetear a alguien
  pide haber puesto la contraseña (y el código, si hay TOTP) hace menos de 10 minutos.
- **Primer arranque:** si no hay ningún administrador, auth crea un **token de configuración**
  de un solo uso (en un _secret_) con el que se crea el primero, ya con TOTP. El usuario por
  defecto `@admin` de ahora pasa a ser ese administrador (conserva sus datos).
- Todo inicio de sesión, fallo, cierre, reseteo o cambio de TOTP va a la **auditoría**.

## 4. users-service

Dueño de **quién es cada usuario y qué puede hacer**. Base `social_apis_users` (usuario propio):
las tablas `users` y `roles` de ahora, con sus reglas (último administrador, rol que alguien
tiene, nadie se da más de lo que tiene) y los ajustes de cada usuario.

- Los permisos siguen en `packages/core/src/permissions.ts` y las reglas de las rutas en
  `apps/api/src/access.ts`; lo único que cambia es que el gateway los saca del token.
- **Cada cambio es un evento** (`user-created`, `user-updated`, `user-disabled`,
  `user-deleted`, `role-changed`). Quien guarda algo de los usuarios lo limpia al recibirlo: los
  seguidos y el historial (siguen en la base principal, ya sin clave ajena hacia `users`), las
  cuentas de las redes (`DATA_DIR`) y las sesiones (auth).
- Desactivar a alguien cierra sus sesiones.

## 5. Watchdog

- Escucha los latidos de todos los servicios y sabe quién está vivo, quién va lento y quién no
  responde (sin latido en 30 s). Lo muestra en Administración → Resumen, con su historial
  reciente, y avisa en el panel.
- **No reinicia nada.** Reiniciar lo hacen las _healthchecks_ y `restart:` de Docker. Dar a un
  servicio el socket de Docker es darle el servidor entero.

## 6. Garage

- Un contenedor `garage` de un solo nodo (factor de réplica 1), con sus volúmenes de datos y
  metadatos, **solo en la red interna** (la API S3 no se publica). La web usa enlaces firmados
  que caducan, servidos a través del gateway.
- **Cubos privados**, uno por uso, y **una clave por servicio limitada a lo suyo**:

  | Cubo      | Qué                                                                   | Escribe       | Lee                                        |
  | --------- | --------------------------------------------------------------------- | ------------- | ------------------------------------------ |
  | `backups` | Copias de la base, **cifradas** con `age` antes de subirlas           | `backup`      | gateway (para descargarlas desde el panel) |
  | `exports` | «Exportar mis datos» y exportaciones del panel (caducan a los 7 días) | gateway       | gateway                                    |
  | `avatars` | Fotos de perfil de los usuarios                                       | users-service | gateway                                    |
  | `media`   | Fotos y vídeos del archivo (**desactivado por defecto**)              | worker        | gateway                                    |

- **Cifrado de las copias:** en el servidor solo está la clave pública de `age`. La privada la
  guarda el usuario fuera del servidor, así que ni quien entre en Garage ni quien se lleve una
  copia puede leerla. Las copias que se descargan desde el panel vienen cifradas (`.dump.age`).
- **Retención** (la de ahora: 14 diarias, 20 con etiqueta) la hace nuestro código, que la apunta
  en la auditoría.
- **Copias existentes:** una vez montado, un paso único las cifra y sube una a una, comprueba
  cada subida (tamaño y suma) y solo entonces quita la local.
- **Fotos y vídeos del archivo** (Administración → Base de datos, desactivado al empezar): el
  worker guarda una copia de los medios de lo guardado (solo de los servidores de medios de las
  redes, como `/api/download`), con un límite de espacio y de tamaño por fichero y elegible por
  red; al llegar al límite se van los más antiguos. El Archivo usa la copia cuando el enlace
  original ya no responde.
- Un disco, un sitio: si muere el disco se pierde todo, copias incluidas. Más adelante, una
  réplica fuera (otro nodo de Garage o un S3 externo); como van cifradas, es seguro.

## 7. Añadir un servicio

- **`@social-apis/service-kit`**: conexión a NATS con su credencial, latidos, registro,
  verificación de tokens (JWKS), `/health`, logs estructurados con id de petición (nunca
  secretos), trazas OpenTelemetry y apagado limpio. Un servicio nuevo no escribe nada de esto.
- **`@social-apis/contracts`**: los temas y eventos con sus esquemas validados y versionados;
  publicar algo mal formado falla en los tests.
- **Registro automático:** al arrancar, cada servicio anuncia sus rutas y su catálogo; el
  gateway las monta solo.
- **`bun run new-service <nombre>`**, como `new-network`: genera el servicio, su credencial
  NATS, sus claves, su entrada en `docker-compose.yml` y sus tests.

## Fases

Cada fase se despliega y se prueba por sí sola; la app funciona igual entre una y otra.

| Fase | Qué                                                                                                                                     | Hecho cuando                                                             |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 0    | Este documento                                                                                                                          | Aprobado                                                                 |
| 1    | NATS, `service-kit` (conexión y latidos), `contracts` y watchdog en el panel                                                            | Cada servicio late; el panel enseña su estado; parar uno se ve en 30 s   |
| 2    | Garage, copias cifradas allí, subida de las existentes, descargas con enlace firmado                                                    | Copias diarias y manuales en Garage, verificadas; el volumen local vacío |
| 3    | Identidad de los servicios y tokens internos (adiós a `x-social-apis-user`)                                                             | Una petición a un servicio sin token válido da 401                       |
| 4    | users-service con su base; migración de `users` y `roles`; eventos                                                                      | Usuarios y roles salen de users-service; borrar uno limpia todo lo suyo  |
| 5    | auth-service y login: contraseñas, sesiones, TOTP obligatorio para administradores, reseteo por administrador, primer administrador     | Sin sesión solo se ve el login; un administrador no entra sin TOTP       |
| 6    | TOTP opcional para el resto, «tus sesiones», emparejar la extensión, confirmación para lo peligroso, cabeceras de seguridad (CSP, HSTS) | Lo peligroso pide la contraseña; la extensión entra solo con su código   |
| 7    | Fotos y vídeos del archivo en Garage (desactivado por defecto)                                                                          | Activado, las imágenes antiguas del Archivo se ven (las copiadas a tiempo) |
| 8    | Registro automático de servicios y `new-service`                                                                                        | Un servicio nuevo aparece sin tocar el gateway                           |

Antes de las fases 2 y 4 se hace una copia de la base; la migración de usuarios guarda lo que
había para poder volver atrás. Con la fase 5, `CLAUDE.md` deja de decir que no hay login.

## Pruebas

- Unitarias de cada pieza (tokens, sesiones, límites, TOTP, reglas de usuarios y roles,
  contratos).
- De integración con NATS, Postgres y Garage de verdad (en contenedores de pruebas): eventos que
  llegan y se aplican, tokens rechazados (caducados, de otro `aud`, mal firmados), copias que se
  suben y se verifican.
- En el navegador: login, segundo paso, reseteo, cierre de sesiones, panel de servicios.

## Fuera de esta propuesta

Registro abierto, correo, inicio de sesión con Google u otros, restaurar copias desde la web
(lo hará el usuario) y varios servidores.
