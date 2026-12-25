import type { TelegramSearchUsers } from '@social-apis/telegram/api-types'
import { apiGet } from '../../lib/api'
import type { SearchAdapter, Suggestion } from '../../lib/search'
import { telegramApi } from './api'
import { resolveTelegramInput, resolveTelegramLink } from './links'
import { t } from '../../lib/i18n'

const TYPE_LABEL = {
  channel: t('telegram.type.channel'),
  group: t('telegram.type.group'),
  user: t('telegram.type.user'),
  bot: t('telegram.type.bot'),
} as const

// Without an account Telegram has no search: the @name typed, if it exists.
export const telegramSearch: SearchAdapter = {
  placeholder: t('telegram.placeholder'),
  resolve: resolveTelegramInput,
  resolveLink: resolveTelegramLink,
  suggest: async (input, signal) => {
    const value = input.trim()
    const link = resolveTelegramLink(value)
    if (link) return [{ id: `link:${link}`, kind: 'post', label: t('net.openLink'), sublabel: value, path: link }]
    if (value.replace(/^@/, '').length < 4) return []
    const data = await apiGet<TelegramSearchUsers>(telegramApi.searchUsers(value), signal).catch(() => null)
    return (data?.profiles ?? []).map((profile): Suggestion => ({
      id: `profile:${profile.username}`,
      kind: 'profile',
      label: profile.username,
      sublabel: `${TYPE_LABEL[profile.type]} · ${profile.title}`,
      image: profile.photo_url,
      verified: profile.verified,
      path: `/telegram/@${profile.username}`,
    }))
  },
}
