import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { Layout } from './components/Layout'
import { NotFound } from './pages/NotFound'
import { ThreadsHome } from './pages/threads/Home'
import { ThreadsPostPage } from './pages/threads/Post'
import { ThreadsProfilePage } from './pages/threads/Profile'
import { ThreadsSearchPage } from './pages/threads/Search'
import { ThreadsTagPage } from './pages/threads/Tag'

export const App = () => (
  <BrowserRouter>
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/threads" replace />} />
        <Route path="threads">
          <Route index element={<ThreadsHome />} />
          <Route path="search" element={<ThreadsSearchPage />} />
          <Route path="tag/:tag" element={<ThreadsTagPage />} />
          <Route path="post/:code" element={<ThreadsPostPage />} />
          {/* /threads/@username */}
          <Route path=":handle" element={<ThreadsProfilePage />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  </BrowserRouter>
)
