import { PersonalTabs } from '../../components/library/PersonalSpace'
import { NetworkHero } from '../../components/NetworkHero'

const NETWORK_IDS = ['threads']

const EXAMPLES = [
  { to: '/threads/@zuck', label: '@zuck' },
  { to: '/threads/@mosseri', label: '@mosseri' },
  { to: '/threads/tag/otan', label: '#otan' },
  { to: '/threads/tag/javascript', label: '#javascript' },
  { to: '/threads/post/DhJACmWiP3Y', label: 'Un post con respuestas' },
  { to: '/threads/search?q=inteligencia%20artificial', label: '«inteligencia artificial»' },
]

export const ThreadsHome = () => (
  <div className="home home-wide">
    <NetworkHero network="threads" examples={EXAMPLES}>
      Busca perfiles, tags, posts o cualquier texto. Las sugerencias salen de Threads mientras escribes.
    </NetworkHero>

    <PersonalTabs networks={NETWORK_IDS} />
  </div>
)
