import { PersonalTabs } from '../../components/library/PersonalSpace'
import { NetworkHero } from '../../components/NetworkHero'

const NETWORK_IDS = ['instagram']

const EXAMPLES = [
  { to: '/instagram/@midu.dev', label: '@midu.dev' },
  { to: '/instagram/@nasa', label: '@nasa' },
  { to: '/instagram/p/DhGSoV5DadM', label: 'Un carrusel' },
  { to: '/instagram/popular/otan', label: 'Populares: otan' },
  { to: '/instagram/popular/inteligencia-artificial', label: 'Populares: inteligencia artificial' },
]

export const InstagramHome = () => (
  <div className="home home-wide">
    <NetworkHero network="instagram" examples={EXAMPLES}>
      Busca perfiles por nombre, pega un enlace de un post o reel, o escribe un tema para ver sus reels más vistos. Los
      perfiles se buscan a través de Threads, así que solo salen cuentas que también tienen Threads.
    </NetworkHero>

    <PersonalTabs networks={NETWORK_IDS} />
  </div>
)
