import { BrowserRouter, Route, Routes } from 'react-router'
import { Layout } from './components/Layout'
import { NetworkLayout } from './components/NetworkLayout'
import { ExplorerPage } from './pages/Explorer'
import { HomePage } from './pages/Home'
import { NetworkProfilePage } from './pages/NetworkProfile'
import { InstagramHome } from './pages/instagram/Home'
import { InstagramLocationPage } from './pages/instagram/Location'
import { InstagramPopularPage } from './pages/instagram/Popular'
import { InstagramPostPage } from './pages/instagram/Post'
import { InstagramProfilePage } from './pages/instagram/Profile'
import { AccountsPage } from './pages/Accounts'
import { XCommunityPage } from './pages/x/Community'
import { XHome } from './pages/x/Home'
import { XPostPage } from './pages/x/Post'
import { XProfilePage } from './pages/x/Profile'
import { XSearchPage } from './pages/x/Search'
import { XBroadcastPage, XSpacePage } from './pages/x/Live'
import { XSportsPage } from './pages/x/Sports'
import { XTrendingPage } from './pages/x/Trending'
import { NotFound } from './pages/NotFound'
import { TikTokExplorePage } from './pages/tiktok/Explore'
import { TikTokHome } from './pages/tiktok/Home'
import { TikTokLivePage } from './pages/tiktok/Live'
import { TikTokProfilePage } from './pages/tiktok/Profile'
import { TikTokSearchPage } from './pages/tiktok/Search'
import { TikTokVideoPage } from './pages/tiktok/Video'
import { GlobalSearchPage } from './pages/Search'
import { ThreadsHome } from './pages/threads/Home'
import { ThreadsPostPage } from './pages/threads/Post'
import { ThreadsProfilePage } from './pages/threads/Profile'
import { ThreadsSearchPage } from './pages/threads/Search'
import { ThreadsTagPage } from './pages/threads/Tag'

export const App = () => (
  <BrowserRouter>
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="explorer" element={<ExplorerPage />} />
        <Route path="search" element={<GlobalSearchPage />} />
        <Route path="accounts" element={<AccountsPage />} />
        <Route path="threads" element={<NetworkLayout id="threads" />}>
          <Route path="perfil" element={<NetworkProfilePage network="threads" />} />
          <Route index element={<ThreadsHome />} />
          <Route path="search" element={<ThreadsSearchPage />} />
          <Route path="tag/:tag" element={<ThreadsTagPage />} />
          <Route path="post/:code" element={<ThreadsPostPage />} />
          {/* /threads/@username */}
          <Route path=":handle" element={<ThreadsProfilePage />} />
        </Route>
        <Route path="instagram" element={<NetworkLayout id="instagram" />}>
          <Route path="perfil" element={<NetworkProfilePage network="instagram" />} />
          <Route index element={<InstagramHome />} />
          <Route path="p/:code" element={<InstagramPostPage />} />
          <Route path="popular/:keyword" element={<InstagramPopularPage />} />
          <Route path="locations/:id" element={<InstagramLocationPage />} />
          {/* /instagram/@username */}
          <Route path=":handle" element={<InstagramProfilePage />} />
        </Route>
        <Route path="x" element={<NetworkLayout id="x" />}>
          <Route path="perfil" element={<NetworkProfilePage network="x" />} />
          <Route index element={<XHome />} />
          <Route path="search" element={<XSearchPage />} />
          <Route path="trending" element={<XTrendingPage />} />
          <Route path="status/:id" element={<XPostPage />} />
          <Route path="communities/:id" element={<XCommunityPage />} />
          <Route path="sports" element={<XSportsPage />} />
          <Route path="broadcasts/:id" element={<XBroadcastPage />} />
          <Route path="spaces/:id" element={<XSpacePage />} />
          {/* /x/@username */}
          <Route path=":handle" element={<XProfilePage />} />
        </Route>
        <Route path="tiktok" element={<NetworkLayout id="tiktok" />}>
          <Route path="perfil" element={<NetworkProfilePage network="tiktok" />} />
          <Route index element={<TikTokHome />} />
          <Route path="search" element={<TikTokSearchPage />} />
          <Route path="explore" element={<TikTokExplorePage />} />
          <Route path="live" element={<TikTokLivePage />} />
          <Route path="video/:id" element={<TikTokVideoPage />} />
          {/* /tiktok/@username */}
          <Route path=":handle" element={<TikTokProfilePage />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  </BrowserRouter>
)
