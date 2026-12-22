import { NetworkStart } from '../../components/NetworkStart'
import { ForYouTab } from '../../components/library/PersonalSpace'

const NETWORK_IDS = ['instagram']

const EXAMPLES = [
  { to: '/instagram/@midu.dev', label: '@midu.dev' },
  { to: '/instagram/@nasa', label: '@nasa' },
  { to: '/instagram/p/DhGSoV5DadM', label: 'Un carrusel' },
  { to: '/instagram/popular/otan', label: 'Populares: otan' },
  { to: '/instagram/popular/inteligencia-artificial', label: 'Populares: inteligencia artificial' },
]

// The network's first tab: «Para ti» with what you follow in it.
export const InstagramHome = () => <ForYouTab networks={NETWORK_IDS} start={<NetworkStart network="instagram" examples={EXAMPLES} />} />
