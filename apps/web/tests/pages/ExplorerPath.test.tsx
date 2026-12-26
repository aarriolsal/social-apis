import { expect, test } from 'bun:test'
import type { ApiEndpoint } from '@social-apis/core'
import { withDom } from '../dom'

const load = withDom(async () => ({ ...(await import('../../src/pages/ExplorerPath')), ...(await import('@testing-library/react')) }))

const entry = { network: 'x', basePath: '/api/x', endpoint: { path: '/users/:username/posts' } as ApiEndpoint }

test('the path with its :params marked, and their values once given', () => {
  const { PathLine, render, cleanup } = load()
  const { rerender } = render(<PathLine entry={entry} />)
  expect(document.querySelector('.explorer-path')?.textContent).toBe('/api/x/users/:username/posts')
  expect(document.querySelector('.path-param')?.textContent).toBe(':username')
  rerender(<PathLine entry={entry} values={{ username: 'NASA' }} />)
  expect(document.querySelector('.path-param')?.textContent).toBe('NASA')
  cleanup()
})
