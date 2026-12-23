// Shapes of the JSON the /api/telegram endpoints return (without ?raw=1).
import type { mapCard, mapChannelInfo, mapChannelPosts, mapChannelSearch, mapComments, mapPost, mapProfile } from './map'

export type TelegramCard = ReturnType<typeof mapCard>
export type TelegramProfile = ReturnType<typeof mapProfile>
export type TelegramChannel = ReturnType<typeof mapChannelInfo>
export type TelegramPosts = ReturnType<typeof mapChannelPosts>
export type TelegramSearch = ReturnType<typeof mapChannelSearch>
export type TelegramPost = ReturnType<typeof mapPost>
export type TelegramComments = ReturnType<typeof mapComments>
export type TelegramComment = TelegramComments['comments'][number]
export type TelegramSearchUsers = { query: string; profiles: TelegramCard[] }
export type { TelegramChatType, TelegramLink, TelegramMedia } from './map'

export type { ApiCatalog } from '@social-apis/core'
