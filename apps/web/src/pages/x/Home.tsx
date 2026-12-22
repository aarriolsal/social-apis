import { NetworkStart } from '../../components/NetworkStart'
import { ForYouTab } from '../../components/library/PersonalSpace'

const NETWORK_IDS = ['x']

const EXAMPLES = [
  { to: '/x/@midudev', label: '@midudev' },
  { to: '/x/@NASA', label: '@NASA' },
  { to: '/x/status/1585341984679469056', label: 'Un post' },
  { to: '/x/communities/1493446837214187523', label: 'Comunidad: Build in Public' },
]

// The network's first tab: «Para ti» with what you follow in it.
export const XHome = () => <ForYouTab networks={NETWORK_IDS} start={<NetworkStart network="x" examples={EXAMPLES} />} />
