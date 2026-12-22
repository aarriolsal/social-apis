import type { Network } from '../networks'

// A network's icon, as its own site serves it (copied in public/networks/).
export const NetworkMark = ({ network, size = 22 }: { network: Pick<Network, 'id' | 'name'>; size?: number }) => (
  <img className="network-mark" src={`/networks/${network.id}.png`} width={size} height={size} alt="" title={network.name} />
)
