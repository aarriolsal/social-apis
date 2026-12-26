import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { DISABLED_NETWORKS, FORBIDDEN_NETWORKS, NETWORKS } from '../networks'
import { Allowed } from './Allowed'
import { t } from '../lib/i18n'
import { ArchivePage } from '../pages/Archive'
import { CollectPage } from '../pages/Collect'
import { CollectTopicPage } from '../pages/CollectTopic'
import { ArchiveProfilePage } from '../pages/ArchiveProfile'
import { ExplorerPage } from '../pages/Explorer'
import { HomePage } from '../pages/Home'
import { NetworkHomePage } from '../pages/Network'
import { NetworkPostPage } from '../pages/NetworkPost'
import { NetworkProfilePage } from '../pages/NetworkProfile'
import { ProfilePage } from '../pages/Profile'
import { NotFound } from '../components/NotFound'
import { SearchPage } from '../pages/Search'
import { Loading } from '../components/States'
import { Layout } from './Layout'
import { NetworkLayout } from './NetworkLayout'

// Its charts' library is loaded only when the page is opened.
const StatsPage = lazy(() => import('../pages/Stats').then((module) => ({ default: module.StatsPage })))
// Only administrators open it.
const AdminPage = lazy(() => import('../pages/Admin').then((module) => ({ default: module.AdminPage })))

// Each network's routes (React Router wants them as <Route> elements, not inside a component):
// those turned off or not allowed say so; the others, their home, search, post, profile and
// own pages.
const networkRoutes = () => [
  ...DISABLED_NETWORKS.map((network) => (
    <Route
      key={`off-${network.id}`}
      path={`${network.id}/*`}
      element={<NotFound title={t('admin.networkOff', { name: network.name })} />}
    />
  )),
  ...FORBIDDEN_NETWORKS.map((network) => (
    <Route
      key={`forbidden-${network.id}`}
      path={`${network.id}/*`}
      element={<NotFound title={t('access.network', { name: network.name })} />}
    />
  )),
  ...NETWORKS.map((network) => (
    <Route key={network.id} path={network.id} element={<NetworkLayout network={network} />}>
      <Route index element={<NetworkHomePage network={network} />} />
      <Route path="perfil" element={<Navigate to={`/perfil?tab=following&red=${network.id}`} replace />} />
      <Route path="search" element={<SearchPage network={network} />} />
      {network.routes.map((route) => (
        <Route key={route.path} path={route.path} element={route.element} />
      ))}
      <Route path={network.post.route} element={<NetworkPostPage network={network} />} />
      <Route path=":handle" element={<NetworkProfilePage network={network} />} />
    </Route>
  )),
]

// Every page of the app. A network's pages come from its definition (src/networks/<id>):
// /<id> is its home, /<id>/@username its profile, its post page at `post.route`, and the rest
// its own routes. /perfil: the accounts, what you follow and
// your history (the old /accounts and /<id>/perfil lead there).
export const App = () => (
  <BrowserRouter>
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route
          path="explorer"
          element={
            <Allowed permission="explorer.view">
              <ExplorerPage />
            </Allowed>
          }
        />
        <Route
          path="estadisticas"
          element={
            <Allowed permission="stats.view">
              <Suspense fallback={<Loading />}>
                <StatsPage />
              </Suspense>
            </Allowed>
          }
        />
        <Route path="search" element={<SearchPage />} />
        <Route
          path="archivo"
          element={
            <Allowed permission="archive.view">
              <ArchivePage />
            </Allowed>
          }
        />
        <Route path="archivo/indice" element={<Navigate to="/recoleccion" replace />} />
        <Route
          path="recoleccion"
          element={
            <Allowed permission="collect.view">
              <CollectPage />
            </Allowed>
          }
        />
        <Route
          path="recoleccion/temas/:query"
          element={
            <Allowed permission="collect.view">
              <CollectTopicPage />
            </Allowed>
          }
        />
        <Route path="archivo/:network/:username" element={<ArchiveProfilePage />} />
        <Route path="perfil" element={<ProfilePage />} />
        <Route
          path="admin"
          element={
            <Suspense fallback={<Loading />}>
              <AdminPage />
            </Suspense>
          }
        />
        <Route path="accounts" element={<Navigate to="/perfil?tab=accounts" replace />} />
        {networkRoutes()}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  </BrowserRouter>
)
