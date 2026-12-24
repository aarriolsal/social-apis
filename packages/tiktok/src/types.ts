// The parts of TikTok's answers that ./map reads. Everything is optional: TikTok
// leaves fields out freely, and the logged-in endpoints are read from captures.

export type TikTokAuthor = {
  id?: string
  uniqueId?: string
  nickname?: string
  avatarThumb?: string
  avatarMedium?: string
  avatarLarger?: string
  signature?: string
  verified?: boolean
  privateAccount?: boolean
  secUid?: string
}

export type TikTokItem = {
  id?: string
  desc?: string
  createTime?: number | string
  author?: TikTokAuthor
  authorStats?: { followerCount?: number }
  stats?: { playCount?: number; diggCount?: number; commentCount?: number; shareCount?: number; collectCount?: number | string }
  statsV2?: { playCount?: string; diggCount?: string; commentCount?: string; shareCount?: string; collectCount?: string }
  video?: {
    duration?: number
    width?: number
    height?: number
    cover?: string
    originCover?: string
    dynamicCover?: string
    playAddr?: string
    downloadAddr?: string
    subtitleInfos?: { LanguageCodeName?: string; Url?: string; Format?: string; Source?: string }[]
  }
  imagePost?: { images?: { imageURL?: { urlList?: string[] } }[]; title?: string }
  music?: { id?: string; title?: string; authorName?: string; original?: boolean; coverThumb?: string; playUrl?: string; duration?: number }
  challenges?: { id?: string; title?: string }[]
  textExtra?: { hashtagName?: string; userUniqueId?: string }[]
  isAd?: boolean
  isPinnedItem?: boolean
  locationCreated?: string
  AIGCDescription?: string
  CategoryType?: number
}

export type TikTokUserDetail = {
  statusCode?: number
  userInfo?: {
    user?: TikTokAuthor & {
      bioLink?: { link?: string }
      createTime?: number
      roomId?: string
      // 1: it has stories now.
      UserStoryStatus?: number
      language?: string
      isOrganization?: number
      commerceUserInfo?: { category?: string }
    }
    stats?: {
      followerCount?: number
      followingCount?: number
      heartCount?: number
      heart?: number
      videoCount?: number
      friendCount?: number
    }
  }
}

export type TikTokVideoDetail = {
  statusCode?: number
  itemInfo?: { itemStruct?: TikTokItem }
}

export type TikTokItemList = {
  itemList?: TikTokItem[]
  item_list?: TikTokItem[]
  hasMore?: boolean
  has_more?: boolean | number
  cursor?: string | number
}

// A profile's playlist («mix»): /api/user/playlist/ and /api/mix/detail/ (mixInfo).
export type TikTokPlaylist = { id?: string; mixId?: string; name?: string; mixName?: string; cover?: string; videoCount?: number }
export type TikTokPlaylists = { playList?: TikTokPlaylist[]; hasMore?: boolean; cursor?: string | number }
export type TikTokPlaylistDetail = { mixInfo?: TikTokPlaylist }

// A profile's stories (/api/story/item_list/), oldest first.
export type TikTokStoryList = { itemList?: TikTokItem[]; HasMoreAfter?: boolean; MaxCursor?: string }

export type TikTokCategory = { name?: string; text?: string; type?: number }

export type TikTokComment = {
  cid?: string
  text?: string
  create_time?: number
  digg_count?: number
  reply_comment_total?: number
  is_author_digged?: boolean
  // In a comment's replies: the reply it answers ('0': the comment itself).
  reply_to_reply_id?: string
  user?: { unique_id?: string; nickname?: string; avatar_thumb?: { url_list?: string[] } }
}

export type TikTokCommentList = { comments?: TikTokComment[] | null; total?: number; has_more?: number | boolean; cursor?: number }

export type TikTokSearchUser = {
  user_info?: {
    uid?: string
    unique_id?: string
    nickname?: string
    signature?: string
    follower_count?: number
    custom_verify?: string
    avatar_thumb?: { url_list?: string[] }
  }
}

export type TikTokSearchAnswer = {
  data?: { type?: number; item?: TikTokItem; user_list?: TikTokSearchUser[] }[]
  item_list?: TikTokItem[]
  user_list?: TikTokSearchUser[]
  has_more?: number | boolean
  cursor?: number
}

export type TikTokLiveRoom = {
  data?: {
    id_str?: string
    title?: string
    user_count?: number
    like_count?: number
    cover?: { url_list?: string[] }
    stats?: { total_user?: number }
    owner?: {
      display_id?: string
      nickname?: string
      bio_description?: string
      avatar_thumb?: { url_list?: string[] }
      follow_info?: { follower_count?: number }
    }
    hashtag?: { title?: string }
  }
}

export type TikTokLiveFeed = { data?: TikTokLiveRoom[]; status_code?: number }
