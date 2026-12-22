import type { CSSProperties } from 'react'
import type { Network } from '../networks'

// A network's coloured badge with its short mark (not its logo).
export const NetworkMark = ({ network, size = 22 }: { network: Pick<Network, 'color' | 'mark' | 'name'>; size?: number }) => (
  <span
    className="network-mark"
    style={{ '--network': network.color, width: size, height: size, fontSize: size * 0.45 } as CSSProperties}
    aria-hidden="true"
    title={network.name}
  >
    {network.mark}
  </span>
)
