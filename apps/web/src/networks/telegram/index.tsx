import type { TelegramSearchUsers } from '@social-apis/telegram/api-types'
import { source } from '../../lib/sources'
import { telegramApi } from './api'
import type { NetworkDefinition } from '../types'
import './styles.css'
import { telegramFeed } from './feed'
import { TELEGRAM_LINKS } from './links'
import { telegramPost, telegramProfile } from './pages'
import { telegramSearch } from './searchAdapter'
import { t } from '../../lib/i18n'

export const telegram: NetworkDefinition = {
  id: 'telegram',
  name: 'Telegram',
  color: '#2aabee',
  tagline: t('telegram.tagline'),
  type: 'text',
  profile: telegramProfile,
  post: telegramPost,
  routes: [],
  examples: [
    { to: '/telegram/@durov', label: '@durov' },
    { to: '/telegram/@telegram', label: '@telegram' },
    { to: '/telegram/@TelegramTips', label: '@TelegramTips' },
    { to: '/telegram/@durov/400', label: t('telegram.aMessage') },
    { to: '/telegram/@telegram?q=stories', label: t('telegram.searchExample') },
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
    posts: () => ({ unavailable: t('telegram.noGlobalSearch') }),
    postsLabel: t('telegram.messages'),
  },
}
