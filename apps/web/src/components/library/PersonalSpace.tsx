import type { ReactNode } from 'react'
import { useAllLibrary } from '../../lib/library'
import { ForYou } from './ForYou'

// «Siguiendo»: what the followed profiles, tags… of these networks have published.
export const ForYouTab = ({ networks, start }: { networks: string[]; start?: ReactNode }) => (
  <ForYou items={useAllLibrary(networks, 'favorites')} start={start} />
)
