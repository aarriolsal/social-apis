# 0007. Garage (S3) para lo pesado y copias siempre cifradas

## Contexto

Las copias de la base y las fotos y vídeos del archivo no caben bien en PostgreSQL ni en un
volumen local, y una copia de la base sin cifrar en el servidor es un riesgo.

## Decisión

Los ficheros pesados van a Garage (S3) con `packages/storage`, con una clave por servicio y lo que
cada una puede en cada cubo escrito solo en `STORAGE_ACCESS`; cada subida se comprueba entera
(`uploadVerified`). Las copias de la base (`apps/backup`) se cifran siempre con age: en el
servidor solo está la clave pública y la privada se guarda fuera.

## Consecuencias

- Restaurar una copia necesita la clave privada, que no está en el servidor: es una operación
  manual y a propósito.
- Las fotos y vídeos solo se copian si un administrador lo activa, solo de los servidores de
  medios de cada red y al ritmo de la recolección.

## Estado

Aceptada.
