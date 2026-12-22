import type { LibraryItem } from '../../lib/library'

export const KIND_LABEL: Record<LibraryItem['kind'], string> = {
  profile: 'Perfil',
  post: 'Post',
  tag: 'Tema',
  search: 'Búsqueda',
  place: 'Lugar',
  community: 'Comunidad',
}
