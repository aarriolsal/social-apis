import { expect, mock, test } from 'bun:test'
import { withDom } from '../dom'
import { registerTestNetworks } from './networks'

const load = withDom(async () => {
  await registerTestNetworks()
  return {
    ...(await import('../../src/pages/AdminRolePermissions')),
    ...(await import('../../src/lib/i18n')),
    ...(await import('../../src/lib/roles')),
    ...(await import('@testing-library/react')),
  }
})

test('networks: one at a time, or all of them (then each one is checked and fixed)', () => {
  const { NetworkPermissions, render, within, fireEvent, cleanup, t } = load()
  const onChange = mock((_value: string[]) => {})
  const screen = within(document.body)
  const { rerender } = render(<NetworkPermissions value={['stats.view']} locked={false} onChange={onChange} />)
  fireEvent.click(screen.getByRole('checkbox', { name: /Threads/ }))
  expect(onChange).toHaveBeenLastCalledWith(['stats.view', 'network.threads'])
  fireEvent.click(screen.getByRole('switch', { name: t('adminRoles.allNetworks') }))
  expect(onChange).toHaveBeenLastCalledWith(['stats.view', 'network.*'])
  rerender(<NetworkPermissions value={['network.*']} locked={false} onChange={onChange} />)
  const x = screen.getByRole('checkbox', { name: /X/ })
  expect(x).toHaveProperty('checked', true)
  expect(x).toHaveProperty('disabled', true)
  cleanup()
})

test('a group: each permission with its note; one that another needs stays checked', () => {
  const { PermissionList, render, within, fireEvent, cleanup, permissionLabel } = load()
  const onChange = mock((_value: string[]) => {})
  const screen = within(document.body)
  render(<PermissionList group="app" value={['collect.manage', 'collect.view']} locked={false} onChange={onChange} />)
  const view = screen.getByRole('checkbox', { name: new RegExp(permissionLabel('collect.view')) })
  expect(view).toHaveProperty('checked', true)
  expect(view).toHaveProperty('disabled', true)
  fireEvent.click(screen.getByRole('checkbox', { name: new RegExp(permissionLabel('stats.view')) }))
  expect(onChange.mock.calls.at(-1)?.[0]).toContain('stats.view')
  cleanup()
})

test('the administrator’s role: nothing can change', () => {
  const { PermissionList, render, within, cleanup } = load()
  const screen = within(document.body)
  render(<PermissionList group="admin" value={[]} locked onChange={() => {}} />)
  expect(screen.getAllByRole('checkbox').every((box) => (box as HTMLInputElement).disabled)).toBe(true)
  cleanup()
})
