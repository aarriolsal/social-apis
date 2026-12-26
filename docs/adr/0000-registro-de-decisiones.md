# 0000. Registro de decisiones de arquitectura

## Contexto

Muchas reglas del proyecto (nada de navegadores, un servicio por red, el bus, la línea base del
lint…) no se entienden mirando solo el código: hay que saber qué problema resolvían y qué se
descartó. Esa explicación estaba repartida entre `CLAUDE.md`, `ARCHITECTURE.md` y los mensajes de
los commits.

## Decisión

Cada decisión que condiciona cómo se escribe el código tiene un ADR en `docs/adr/`, numerado
(`NNNN-titulo.md`), con cuatro apartados: **Contexto** (el problema), **Decisión** (lo que se
hace), **Consecuencias** (lo que cuesta y lo que obliga) y **Estado** (`Aceptada`, o
`Sustituida por NNNN`). Un ADR no se reescribe cuando la decisión cambia: se escribe otro que lo
sustituye, y el viejo dice por cuál.

## Consecuencias

- Antes de cambiar una de estas reglas se lee su ADR; si se cambia, va un ADR nuevo.
- `CLAUDE.md` y `ARCHITECTURE.md` siguen contando **cómo** es el sistema; los ADR, **por qué**.

## Estado

Aceptada.
