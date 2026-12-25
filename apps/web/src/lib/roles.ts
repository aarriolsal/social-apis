// The permissions as the roles' editor shows them: their names and notes (locales
// `permissions.<id with _>`); the rest of its rules are in roleRules.ts.
import type { FixedPermission } from '@social-apis/core'
import { t } from './i18n'

export { permissionsOf, requiredBy, roleIdOf } from './roleRules'

const keyOf = (id: FixedPermission) => id.replace(/\./g, '_')

export const permissionLabel = (id: FixedPermission) => t(`permissions.${keyOf(id)}.label` as never)
export const permissionNote = (id: FixedPermission) => t(`permissions.${keyOf(id)}.note` as never)
