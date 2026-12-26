# Decisiones de arquitectura

Por qué el sistema es como es (el cómo está en `../ARCHITECTURE.md`). Cómo se escriben: [0000](0000-registro-de-decisiones.md).

| ADR | Decisión |
| --- | --- |
| [0000](0000-registro-de-decisiones.md) | Registro de decisiones de arquitectura |
| [0001](0001-sin-navegadores.md) | Sin navegadores: solo peticiones HTTP directas |
| [0002](0002-un-servicio-por-red.md) | Un servicio por red y una pasarela |
| [0003](0003-bus-nats-con-contratos.md) | Bus NATS con credencial por servicio y contratos tipados |
| [0004](0004-tokens-entre-servicios.md) | Tokens Ed25519 entre servicios, firmados por `auth` |
| [0005](0005-una-base-por-servicio.md) | Una base de datos por servicio y eventos con outbox |
| [0006](0006-login-y-sesiones.md) | Login propio: cookie HttpOnly, Argon2id y segundo factor |
| [0007](0007-almacen-y-copias-cifradas.md) | Garage (S3) para lo pesado y copias siempre cifradas |
| [0008](0008-linea-base-del-lint.md) | Reglas estrictas con una línea base que solo encoge |
| [0009](0009-tests-junto-a-src.md) | Tests en `tests/` con la estructura de `src/` |
| [0010](0010-configuracion-y-logs.md) | Configuración comprobada al arrancar y logs JSON con id de petición |
| [0011](0011-registro-de-redes-en-la-web.md) | La web descubre las redes por un registro |
