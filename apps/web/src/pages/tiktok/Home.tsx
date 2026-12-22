import { NetworkStart } from '../../components/NetworkStart'
import { ForYouTab } from '../../components/library/PersonalSpace'

const NETWORK_IDS = ['tiktok']

const EXAMPLES = [
  { to: '/tiktok/@nasa', label: '@nasa' },
  { to: '/tiktok/@tiktok', label: '@tiktok' },
  { to: '/tiktok/@natgeo', label: '@natgeo' },
]

// The network's first tab: «Para ti» with what you follow in it.
export const TikTokHome = () => <ForYouTab networks={NETWORK_IDS} start={<NetworkStart network="tiktok" examples={EXAMPLES} />} />
