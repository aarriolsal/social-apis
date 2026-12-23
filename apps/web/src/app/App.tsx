import { BrowserRouter, Route, Routes } from 'react-router'
import { NETWORKS } from '../networks'
import { AccountsPage } from '../pages/Accounts'
import { ArchivePage } from '../pages/Archive'
import { ArchiveIndexPage } from '../pages/ArchiveIndex'
import { ArchiveProfilePage } from '../pages/ArchiveProfile'
import { ExplorerPage } from '../pages/Explorer'
import { HomePage } from '../pages/Home'
import { NetworkHomePage, NetworkProfilePage } from '../pages/Network'
import { NotFound } from '../components/NotFound'
import { GlobalSearchPage } from '../pages/Search'
import { Layout } from './Layout'
import { NetworkLayout } from './NetworkLayout'

// Every page of the app. A network's pages come from its definition (src/networks/<id>):
// /<id> is its home, /<id>/perfil what you follow in it, and the rest its own routes.
export const App = () => (
  <BrowserRouter>
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="explorer" element={<ExplorerPage />} />
        <Route path="search" element={<GlobalSearchPage />} />
        <Route path="archivo" element={<ArchivePage />} />
        <Route path="archivo/indice" element={<ArchiveIndexPage />} />
        <Route path="archivo/:network/:username" element={<ArchiveProfilePage />} />
        <Route path="accounts" element={<AccountsPage />} />
        {NETWORKS.map((network) => (
          <Route key={network.id} path={network.id} element={<NetworkLayout network={network} />}>
            <Route index element={<NetworkHomePage network={network} />} />
            <Route path="perfil" element={<NetworkProfilePage network={network} />} />
            {network.routes.map((route) => (
              <Route key={route.path} path={route.path} element={route.element} />
            ))}
          </Route>
        ))}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  </BrowserRouter>
)
