import { describe, expect, test } from 'bun:test'
import {
  allows,
  allPermissions,
  asPermissions,
  isPermission,
  opensAdministration,
  PERMISSIONS,
  ROLE_ID,
  withImplied,
} from '../src/permissions'

const NETWORKS = ['threads', 'x']

describe('permissions', () => {
  test('ids are unique and what they imply exists', () => {
    const ids = PERMISSIONS.map((permission) => permission.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const permission of PERMISSIONS)
      for (const implied of 'implies' in permission ? permission.implies : []) expect(ids).toContain(implied)
  })

  test('isPermission: fixed ones, all networks and only networks that exist', () => {
    expect(isPermission('archive.view', NETWORKS)).toBe(true)
    expect(isPermission('network.*', NETWORKS)).toBe(true)
    expect(isPermission('network.x', NETWORKS)).toBe(true)
    expect(isPermission('network.myspace', NETWORKS)).toBe(false)
    expect(isPermission('admin.everything', NETWORKS)).toBe(false)
    expect(isPermission(3, NETWORKS)).toBe(false)
  })

  test('asPermissions keeps what a role may name and leaves out the rest', () => {
    expect(asPermissions(['stats.view', 'network.x', 'network.nueva', 'nothing', 'admin'])).toEqual([
      'stats.view',
      'network.x',
      'network.nueva',
    ])
  })

  test('withImplied adds what each implies, once, networks first', () => {
    expect(withImplied(['admin.database.destructive', 'network.x', 'collect.manage', 'collect.view'])).toEqual([
      'network.x',
      'collect.view',
      'collect.manage',
      'admin.database',
      'admin.database.destructive',
    ])
  })

  test('allows: exact, and network.* for any network', () => {
    expect(allows(['archive.view'], 'archive.view')).toBe(true)
    expect(allows(['archive.view'], 'stats.view')).toBe(false)
    expect(allows(['network.*'], 'network.tiktok')).toBe(true)
    expect(allows(['network.x'], 'network.tiktok')).toBe(false)
    expect(allows(['network.*'], 'archive.view')).toBe(false)
  })

  test('the administrator has everything; the administration opens with any admin permission', () => {
    const all = allPermissions()
    for (const permission of PERMISSIONS) expect(all).toContain(permission.id)
    expect(allows(all, 'network.telegram')).toBe(true)
    expect(opensAdministration(['admin.audit'])).toBe(true)
    expect(opensAdministration(['archive.view', 'network.*'])).toBe(false)
  })

  test('role ids', () => {
    expect(ROLE_ID.test('editor')).toBe(true)
    expect(ROLE_ID.test('solo-lectura')).toBe(true)
    expect(ROLE_ID.test('Editor')).toBe(false)
    expect(ROLE_ID.test('-x')).toBe(false)
    expect(ROLE_ID.test('a')).toBe(false)
  })
})
