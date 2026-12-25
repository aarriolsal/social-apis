import type { LibraryItem } from '../../lib/library'
import { t } from '../../lib/i18n'

export const KIND_LABEL: Record<LibraryItem['kind'], string> = {
  profile: t('kinds.profile'),
  post: t('kinds.post'),
  tag: t('kinds.tag'),
  search: t('kinds.search'),
  place: t('kinds.place'),
  community: t('kinds.community'),
}
