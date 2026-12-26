// The permissions as the roles' editor shows them: their names and notes (locales
// `permissions.<id with _>`); the rest of its rules are in roleRules.ts.
import type { FixedPermission } from '@social-apis/core'
import { textOf } from './i18n'

export { permissionsOf, requiredBy, roleIdOf } from './roleRules'

const keyOf = (id: FixedPermission) => id.replace(/\./g, '_')

export const permissionLabel = (id: FixedPermission) => textOf(`permissions.${keyOf(id)}.label`)
export const permissionNote = (id: FixedPermission) => textOf(`permissions.${keyOf(id)}.note`)
