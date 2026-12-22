import type { ReactNode } from 'react'
import { useAllLibrary } from '../../lib/library'
import { ForYou } from './ForYou'
import { Following } from './Following'
import { History } from './History'

// «Para ti»: what the followed profiles, tags… of these networks have published.
export const ForYouTab = ({ networks, start }: { networks: string[]; start?: ReactNode }) => (
  <ForYou items={useAllLibrary(networks, 'favorites')} start={start} />
)

// «Perfil»: what you follow and what you opened, side by side.
export const ProfileTab = ({ networks }: { networks: string[] }) => {
  const following = useAllLibrary(networks, 'favorites')
  const history = useAllLibrary(networks, 'history')
  return (
    <div className="home-columns">
      <Following items={following} />
      <History items={history} networks={networks} />
    </div>
  )
}
