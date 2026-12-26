// Two networks for the pages' tests, registered as networks/index.ts would: the real ones
// load every network's pages, which these tests don't need.
import type { NetworkDefinition } from '../../src/networks/types'

const network = (id: string, name: string) =>
  ({
    id,
    name,
    color: 'var(--accent)',
    textLinks: { mention: (handle: string) => `/${id}/@${handle}`, hashtag: (tag: string) => `/${id}/search?q=%23${tag}` },
  }) as unknown as NetworkDefinition

export const registerTestNetworks = async () => {
  const { registerNetworks } = await import('../../src/networks/registry')
  registerNetworks([network('x', 'X'), network('threads', 'Threads')])
}
