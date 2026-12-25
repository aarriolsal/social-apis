// The rules of the roles' editor that need no texts: the permissions of a group, which one
// makes another necessary, and a role's id from its name.
import { PERMISSIONS, type FixedPermission, type PermissionGroup } from '@social-apis/core'

export const permissionsOf = (group: PermissionGroup): FixedPermission[] =>
  PERMISSIONS.filter((permission) => permission.group === group).map((permission) => permission.id)

// For each permission another one implies: those that imply it (checked, it can't be unchecked).
export const requiredBy = (granted: readonly string[]) => {
  const by = new Map<string, FixedPermission[]>()
  for (const permission of PERMISSIONS)
    if (granted.includes(permission.id) && 'implies' in permission)
      for (const implied of permission.implies) by.set(implied, [...(by.get(implied) ?? []), permission.id])
  return by
}

// A role's id from its name: «Solo lectura» → solo-lectura (what ROLE_ID accepts).
export const roleIdOf = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
