import { Link } from 'react-router'
import { PersonalTabs } from '../../components/library/PersonalSpace'
import { NetworkHero } from '../../components/NetworkHero'
import { TrendingPreview } from './Trending'

const NETWORK_IDS = ['x']

const EXAMPLES = [
  { to: '/x/@midudev', label: '@midudev' },
  { to: '/x/@NASA', label: '@NASA' },
  { to: '/x/status/1585341984679469056', label: 'Un post' },
  { to: '/x/communities/1493446837214187523', label: 'Comunidad: Build in Public' },
]

export const XHome = () => (
  <div className="home home-wide">
    <NetworkHero network="x" examples={EXAMPLES}>
      Abre un perfil por su @nombre o pega un enlace de un post, perfil o comunidad. Sin sesión, X no deja buscar: de cada
      perfil enseña sus 5 últimos posts, sus 5 más populares y sus destacados.
    </NetworkHero>

    <PersonalTabs networks={NETWORK_IDS} />

    <section className="home-section">
      <div className="section-head">
        <h2>Tendencias de hoy</h2>
        <Link to="/x/trending" className="text-button">
          Ver todas →
        </Link>
      </div>
      <TrendingPreview />
    </section>
  </div>
)
