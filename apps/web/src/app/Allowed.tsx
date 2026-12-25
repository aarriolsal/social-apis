import type { ReactNode } from 'react'
import type { Permission } from '@social-apis/core'
import { NotFound } from '../components/NotFound'
import { may } from '../lib/access'
import { t } from '../lib/i18n'

// A page only for those whose role allows `permission`; the others are told so.
export const Allowed = ({ permission, children }: { permission: Permission; children: ReactNode }) =>
  may(permission) ? children : <NotFound title={t('access.denied')} />
