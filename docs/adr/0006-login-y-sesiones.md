# 0006. Login propio: cookie HttpOnly, Argon2id y segundo factor

## Contexto

La app guarda sesiones de redes de cada usuario: quien entra como otro puede leer en su nombre.
El acceso tiene que ser fuerte y no dejar secretos a la vista de la web.

## Decisión

El servicio `auth` lleva el login con su propia base: contraseñas con Argon2id, sesión en una
cookie `HttpOnly` (la web nunca ve un token), segundo factor TOTP obligatorio para el rol `admin`
con el secreto cifrado y la clave fuera de la base, y nada de registro abierto (las contraseñas
se eligen con un enlace de un administrador o, para el primero, con `apps/auth/src/reset.ts`).
Quién es cada petición lo decide solo `currentUser` en la pasarela; lo peligroso pide volver a
demostrar quién se es (`reauthGuard`).

## Consecuencias

- Nada de contraseñas, códigos ni tokens en logs, respuestas, auditoría ni URLs.
- Las peticiones que cambian algo deben venir de la propia web (`Origin`), salvo las rutas de la
  extensión.

## Estado

Aceptada.
