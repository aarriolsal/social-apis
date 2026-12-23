import type { TelegramSearchUsers } from '@social-apis/telegram/api-types'
import { source } from '../../lib/sources'
import { telegramApi } from './api'
import type { NetworkDefinition } from '../types'
import './styles.css'
import { telegramFeed } from './feed'
import { TELEGRAM_LINKS } from './links'
import { TelegramPostPage } from './Post'
import { TelegramProfilePage } from './Profile'
import { telegramSearch } from './searchAdapter'

export const telegram: NetworkDefinition = {
  id: 'telegram',
  name: 'Telegram',
  color: '#2aabee',
  tagline: 'Canales públicos con sus mensajes, fotos, vídeos, búsqueda y comentarios; fichas de grupos, personas y bots. Sin cuenta.',
  routes: [
    { path: ':handle/:id', element: <TelegramPostPage /> },
    { path: ':handle', element: <TelegramProfilePage /> },
  ],
  examples: [
    { to: '/telegram/@durov', label: '@durov' },
    { to: '/telegram/@telegram', label: '@telegram' },
    { to: '/telegram/@TelegramTips', label: '@TelegramTips' },
    { to: '/telegram/@durov/400', label: 'Un mensaje' },
    { to: '/telegram/@telegram?q=stories', label: 'Buscar «stories» en @telegram' },
  ],
  search: telegramSearch,
  textLinks: TELEGRAM_LINKS,
  feed: telegramFeed,
  find: {
    // Without an account Telegram only says whether a @name exists.
    profiles: (query) =>
      source(telegramApi.searchUsers(query), (data: TelegramSearchUsers) =>
        data.profiles.map((profile) => ({
          username: profile.username,
          name: profile.title,
          bio: profile.description,
          verified: profile.verified,
          avatar: profile.photo_url,
        })),
      ),
    posts: () => ({ unavailable: 'sin cuenta solo se busca dentro de un canal: ábrelo y usa su buscador.' }),
    postsLabel: 'Mensajes',
  },
}
