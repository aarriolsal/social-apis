# 0011. La web descubre las redes por un registro

## Contexto

`components/library` necesita la red de cada elemento que pinta (su nombre, su icono, sus
enlaces), y las redes usan esos mismos componentes: el import daba la vuelta (red → componentes →
lista de redes → red) en 28 ficheros.

## Decisión

`networks/registry.ts` guarda las redes y no importa ninguna; `networks/index.ts` las registra al
cargarse y exporta las listas para las páginas. Los componentes compartidos buscan la red en el
registro cuando pintan. Las capas de la web (`app → pages → networks → components, lib`) y la
ausencia de ciclos las comprueba el lint.

## Consecuencias

- Un módulo que no sea una página no debe leer las listas al cargarse, sino al usarlas.
- Una red nueva solo se añade a `registerNetworks([...])` (lo hace `bun run new-network`).

## Estado

Aceptada (fase C de calidad, `437c147`).
