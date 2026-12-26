// The administration's roles (/api/admin/roles…): what each one allows.

import type { NetworkApi } from '@social-apis/core/server'
import { isPermission, ROLE_ID } from '@social-apis/core'
import { type RoleChange } from '@social-apis/contracts'
import { mayChangeRole } from './access'
import { forgetCurrentUser, refuse } from './auth'
import { createRole, deleteRole, listRoles, updateRole } from './users'
import { isBody, readJson } from '@social-apis/core/server'
import { audited, text, type AdminEnv } from './adminCommon'
import type { Context, Hono } from 'hono'

export const adminRoleRoutes = (routes: Hono<AdminEnv>, { apis }: { apis: NetworkApi[] }) => {
  const ROLE_ERRORS = {
    role_taken: [409, 'A role with that id already exists'],
    locked_role: [409, 'The administrator role always has every permission'],
    built_in_role: [409, 'Built-in roles cannot be deleted'],
    role_in_use: [409, 'Some users have this role: give them another one first'],
    not_found: [404, 'Not Found'],
  } as const
  const networkIds = apis.map((api) => api.id)

  // Checks what the web sends to create or change a role; a string is what's wrong.
  const parseRole = (body: unknown, partial: boolean): (RoleChange & { id?: string }) | string => {
    if (!isBody(body)) return 'Invalid body'
    const change: RoleChange & { id?: string } = {}
    if (!partial) {
      if (typeof body.id !== 'string' || !ROLE_ID.test(body.id)) return 'Invalid id: 2-32 lowercase letters, digits or hyphens'
      change.id = body.id
    }
    if ('name' in body || !partial) {
      const name = text(body.name, 60)
      if (!name) return 'Invalid name'
      change.name = name
    }
    if ('description' in body) {
      if (typeof body.description !== 'string' || body.description.length > 300) return 'Invalid description'
      change.description = body.description.trim()
    }
    if ('permissions' in body || !partial) {
      const permissions = body.permissions
      if (!Array.isArray(permissions)) return 'Invalid permissions'
      const unknown = permissions.filter((permission) => !isPermission(permission, networkIds))
      if (unknown.length) return `Unknown permissions: ${unknown.join(', ')}`
      change.permissions = [...new Set(permissions.filter((permission) => isPermission(permission, networkIds)))]
    }
    return change
  }

  const roleRefused = (context: Context<AdminEnv>, error: keyof typeof ROLE_ERRORS) =>
    context.json({ error, message: ROLE_ERRORS[error][1] }, ROLE_ERRORS[error][0])

  // Every role, with how many users have it.
  routes.get('/roles', async (context) => {
    return context.json({ roles: await listRoles() })
  })

  routes.post('/roles', async (context) => {
    const change = parseRole(await readJson(context), false)
    if (typeof change === 'string') return context.json({ error: change }, 400)
    // parseRole asks for all three when it isn't a change (partial: false).
    const { id, name, permissions } = change
    if (!id || !name || !permissions) return context.json({ error: 'Invalid body' }, 400)
    const created = await audited(context, { action: 'role.create', target: id, details: { permissions } }, () =>
      createRole({ id, name, ...(change.description === undefined ? {} : { description: change.description }), permissions }),
    )
    if (typeof created === 'string') return roleRefused(context, created)
    return context.json({ role: { ...created, users: 0 } }, 201)
  })

  routes.patch('/roles/:id', async (context) => {
    const id = context.req.param('id')
    const change = parseRole(await readJson(context), true)
    if (typeof change === 'string') return context.json({ error: change }, 400)
    if (!mayChangeRole(context.get('user'), id)) return refuse(context)
    const updated = await audited(context, { action: 'role.update', target: id, details: { ...change } }, () => updateRole(id, change))
    // Who has it may now do more or less.
    forgetCurrentUser()
    if (typeof updated === 'string') return roleRefused(context, updated)
    return context.json({ role: updated })
  })

  routes.delete('/roles/:id', async (context) => {
    const id = context.req.param('id')
    if (!mayChangeRole(context.get('user'), id)) return refuse(context)
    const result = await audited(context, { action: 'role.delete', target: id }, () => deleteRole(id))
    if (result !== true) return roleRefused(context, result)
    return context.json({ ok: true })
  })
}
