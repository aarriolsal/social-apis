// A network's icon, as its own site serves it (copied in public/networks/).
export const NetworkMark = ({ network, size = 22 }: { network: { id: string; name: string }; size?: number }) => (
  <img className="network-mark" src={`/networks/${network.id}.png`} width={size} height={size} alt="" title={network.name} />
)
