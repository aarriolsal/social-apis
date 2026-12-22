import { Examples } from '../../components/Examples'
import { ForYouTab } from '../../components/library/PersonalSpace'

const NETWORK_IDS = ['threads']

const EXAMPLES = [
  { to: '/threads/@zuck', label: '@zuck' },
  { to: '/threads/@mosseri', label: '@mosseri' },
  { to: '/threads/tag/otan', label: '#otan' },
  { to: '/threads/tag/javascript', label: '#javascript' },
  { to: '/threads/post/DhJACmWiP3Y', label: 'Un post con respuestas' },
  { to: '/threads/search?q=inteligencia%20artificial', label: '«inteligencia artificial»' },
]

// The network's first tab: «Para ti» with what you follow in it.
export const ThreadsHome = () => <ForYouTab networks={NETWORK_IDS} start={<Examples examples={EXAMPLES} />} />
