import { Link } from 'react-router'
import { PersonalTabs } from '../../components/library/PersonalSpace'
import { NetworkHero } from '../../components/NetworkHero'
import { ExploreVideos } from './Explore'
import { LiveRooms } from './Live'

const NETWORK_IDS = ['tiktok']

const EXAMPLES = [
  { to: '/tiktok/@nasa', label: '@nasa' },
  { to: '/tiktok/@tiktok', label: '@tiktok' },
  { to: '/tiktok/@natgeo', label: '@natgeo' },
]

export const TikTokHome = () => (
  <div className="home home-wide">
    <NetworkHero network="tiktok" examples={EXAMPLES}>
      Abre un perfil por su @nombre o pega el enlace de un vídeo. Sin sesión se ven perfiles con sus vídeos, cada vídeo con
      sus comentarios y relacionados, «Explorar» y los directos. Para buscar hace falta una cuenta conectada en «Cuentas».
    </NetworkHero>

    <PersonalTabs networks={NETWORK_IDS} />

    <section className="home-section">
      <div className="section-head">
        <h2>Explorar</h2>
        <Link to="/tiktok/explore" className="text-button">
          Ver más →
        </Link>
      </div>
      <ExploreVideos category={120} limit={6} />
    </section>

    <section className="home-section">
      <div className="section-head">
        <h2>En directo</h2>
        <Link to="/tiktok/live" className="text-button">
          Ver todos →
        </Link>
      </div>
      <LiveRooms limit={6} />
    </section>
  </div>
)
