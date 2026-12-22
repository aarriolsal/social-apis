import { useAllLibrary } from '../../lib/library'
import { useTab, type Tab } from '../../lib/useTab'
import { Tabs } from '../Tabs'
import { ForYou } from './ForYou'
import { Following } from './Following'
import { History } from './History'

// «Para ti»: what the followed profiles, tags… of these networks have published.
export const ForYouTab = ({ networks }: { networks: string[] }) => <ForYou items={useAllLibrary(networks, 'favorites')} />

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

type PersonalTab = 'for-you' | 'profile'
const TABS: Tab<PersonalTab>[] = [
  { id: 'for-you', label: 'Para ti' },
  { id: 'profile', label: 'Perfil' },
]

// A network's own «Para ti» and «Perfil», on its home page.
export const PersonalTabs = ({ networks }: { networks: string[] }) => {
  const [tab, setTab] = useTab(TABS)
  return (
    <section className="personal-space">
      <Tabs tabs={TABS} current={tab} onSelect={setTab} />
      {tab === 'for-you' ? <ForYouTab networks={networks} /> : <ProfileTab networks={networks} />}
    </section>
  )
}
