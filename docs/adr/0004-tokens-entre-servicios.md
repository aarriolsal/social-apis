# 0004. Tokens Ed25519 entre servicios, firmados por `auth`

## Contexto

Un servicio de red tiene que saber de qué usuario es cada petición (para leer su sesión) y que
viene de la pasarela, sin fiarse de cabeceras que podría poner cualquiera.

## Decisión

El servicio `auth` firma tokens cortos con Ed25519, para un destinatario y un usuario, y publica
por el bus las claves públicas con las que se comprueban (rotándolas). La pasarela pide uno por
servicio y usuario (`createTokenSource`) y lo manda en `authorization`; el servicio lo comprueba
(`createTokenVerifier`) y no atiende nada sin un token válido. Quién puede pedir qué está en
`mayHaveToken` (`packages/contracts`).

## Consecuencias

- Sin bus un servicio de red rechaza todo, salvo en desarrollo con `SERVICE_TOKENS=off`.
- Si `auth` reinicia y sus claves cambian, la pasarela pide el token otra vez.
- Nunca se reenvía lo que mandó el cliente: la pasarela borra `authorization` y pone el suyo.

## Estado

Aceptada.
