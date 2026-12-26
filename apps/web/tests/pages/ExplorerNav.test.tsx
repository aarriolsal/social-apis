import { expect, mock, test } from 'bun:test'
import type { ExplorerEntry } from '../../src/lib/explorer'
import { withDom } from '../dom'
import { registerTestNetworks } from './networks'

const load = withDom(async () => {
  await registerTestNetworks()
  return {
    ...(await import('../../src/pages/ExplorerNav')),
    ...(await import('../../src/lib/explorer')),
    ...(await import('../../src/lib/i18n')),
    ...(await import('@testing-library/react')),
  }
})

const entry = (network: string, group: string, path: string, summary: string) =>
  ({ network, basePath: `/api/${network}`, endpoint: { method: 'GET', path, summary, group, params: [] } }) as unknown as ExplorerEntry

const USER_X = entry('x', 'Usuarios', '/users/:username', 'Un perfil')
const POST_X = entry('x', 'Posts', '/posts/:id', 'Un post')
const USER_THREADS = entry('threads', 'Usuarios', '/users/:username', 'Un perfil de Threads')

test('a tab per network, with how many endpoints each has, and choosing another', () => {
  const { NetworkTabs, render, within, fireEvent, cleanup } = load()
  const onSelect = mock((_id: string) => {})
  const screen = within(document.body)
  render(<NetworkTabs current="x" count={(id) => (id === 'x' ? 2 : 1)} onSelect={onSelect} />)
  expect(screen.getByRole('tab', { name: /X/ }).getAttribute('aria-selected')).toBe('true')
  expect(screen.getByRole('tab', { name: /Threads/ }).textContent).toContain('1')
  fireEvent.click(screen.getByRole('tab', { name: /Threads/ }))
  expect(onSelect).toHaveBeenCalledWith('threads')
  cleanup()
})

test('while searching, no network is the chosen one', () => {
  const { NetworkTabs, render, within, cleanup } = load()
  const screen = within(document.body)
  render(<NetworkTabs current={null} count={undefined} onSelect={() => {}} />)
  expect(screen.getAllByRole('tab').every((tab) => tab.getAttribute('aria-selected') === 'false')).toBe(true)
  cleanup()
})

test('a network’s endpoints by group, the chosen one marked, and picking another', () => {
  const { EndpointNav, entryId, render, within, fireEvent, cleanup } = load()
  const onSelect = mock((_entry: ExplorerEntry) => {})
  const screen = within(document.body)
  render(
    <EndpointNav
      groups={['Usuarios', 'Posts']}
      visible={[USER_X, POST_X]}
      searching={false}
      networkId="x"
      selectedId={entryId(USER_X)}
      filter=""
      onSelect={onSelect}
    />,
  )
  expect(screen.getByRole('button', { name: /Un perfil/ }).getAttribute('aria-current')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: /Un post/ }))
  expect(onSelect).toHaveBeenCalledWith(POST_X)
  cleanup()
})

test('searching keeps the same group of two networks apart, and says when nothing matches', () => {
  const { EndpointNav, render, within, cleanup, t } = load()
  const screen = within(document.body)
  const { rerender } = render(
    <EndpointNav
      groups={['x\u0000Usuarios', 'threads\u0000Usuarios']}
      visible={[USER_X, USER_THREADS]}
      searching
      networkId="x"
      selectedId={undefined}
      filter="perfil"
      onSelect={() => {}}
    />,
  )
  expect(screen.getAllByText('Usuarios')).toHaveLength(2)
  rerender(<EndpointNav groups={[]} visible={[]} searching networkId="x" selectedId={undefined} filter="nada" onSelect={() => {}} />)
  expect(screen.getByText(t('explorer.noMatch', { filter: 'nada' }))).toBeTruthy()
  cleanup()
})
