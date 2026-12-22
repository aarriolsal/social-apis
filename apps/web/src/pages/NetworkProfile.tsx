import { ProfileTab } from '../components/library/PersonalSpace'

// A network's «Perfil» tab: what you follow in it and what you opened.
export const NetworkProfilePage = ({ network }: { network: string }) => <ProfileTab networks={[network]} />
