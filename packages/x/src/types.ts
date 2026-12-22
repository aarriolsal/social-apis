// Shapes of X's GraphQL answers for a logged-out visitor (only the fields this package reads).

export type XUserResult = {
  __typename?: string
  rest_id: string
  core?: { name?: string; screen_name: string; created_at_ms?: number }
  avatar?: { image_url?: string }
  banner?: { image_url?: string }
  location?: { location?: string }
  profile_bio?: {
    description?: string
    entities?: { url?: { urls?: XUrlEntity[] }; description?: { urls?: XUrlEntity[] } }
  }
  relationship_counts?: { followers?: number; following?: number }
  tweet_counts?: { tweets?: number; media_tweets?: number }
  verification?: { is_blue_verified?: boolean; verified_type?: string }
  privacy?: { protected?: boolean }
  professional?: { category?: { name?: string }[] }
  legacy_extended_profile?: { birthdate?: { day?: number; month?: number; year?: number } }
  profile_image_shape?: string
  // The older shape, still used by some answers (e.g. logged-in search).
  is_blue_verified?: boolean
  legacy?: {
    screen_name?: string
    name?: string
    description?: string
    profile_image_url_https?: string
    followers_count?: number
    verified?: boolean
  }
}

export type XUrlEntity = { url: string; expanded_url?: string; display_url?: string }

export type XMediaEntity = {
  type: 'photo' | 'video' | 'animated_gif' | string
  media_url_https: string
  ext_alt_text?: string | null
  original_info?: { width?: number; height?: number }
  video_info?: { duration_millis?: number; variants?: { content_type?: string; bitrate?: number; url: string }[] }
}

export type XCard = {
  legacy?: {
    name?: string
    url?: string
    binding_values?: {
      key: string
      value: { string_value?: string; image_value?: { url: string; width?: number; height?: number } }
    }[]
  }
}

export type XTweetResult = {
  __typename?: string
  rest_id: string
  // TweetWithVisibilityResults wraps the tweet.
  tweet?: XTweetResult
  core?: { user_results?: { result?: XUserResult | null } }
  counts?: {
    favorite_count?: number
    retweet_count?: number
    reply_count?: number
    quote_count?: number
    bookmark_count?: number
  }
  details?: { full_text?: string; created_at_ms?: number; display_text_range?: [number, number] }
  note_tweet?: { note_tweet_results?: { result?: { text?: string } } }
  legacy?: {
    lang?: string
    possibly_sensitive?: boolean
    // The older shape, still used by some answers (e.g. logged-in search).
    full_text?: string
    created_at?: string
    display_text_range?: [number, number]
    favorite_count?: number
    retweet_count?: number
    reply_count?: number
    quote_count?: number
    bookmark_count?: number
    entities?: { urls?: XUrlEntity[]; media?: XMediaEntity[] }
    extended_entities?: { media?: XMediaEntity[] }
  }
  media_entities2?: XMediaEntity[]
  url_entities?: XUrlEntity[]
  mention_entities?: { screen_name?: string }[]
  views?: { count?: string }
  card?: XCard | null
  quoted_tweet_results?: { result?: XTweetResult | null } | null
}

export type XTimelineEntry = { entry_id: string; content: Record<string, unknown> }

export type XTimelineInstruction = {
  __typename: string
  entries?: XTimelineEntry[]
  entry?: XTimelineEntry
}

export type XTimeline = { instructions?: XTimelineInstruction[] }

export type XUserData = { user_result_by_screen_name?: { result?: XUserResult | null } | null }

export type XUserPostsData = {
  user_result_by_screen_name?: { result?: { profile_user_originals_timeline?: { timeline?: XTimeline } } | null } | null
}

export type XTweetData = { tweet_result_by_rest_id?: { result?: XTweetResult | null } | null }

export type XTweetDetailData = { threaded_conversation_with_injections_v2?: XTimeline | null }

export type XCommunityResult = {
  __typename?: string
  rest_id: string
  name?: string
  description?: string
  question?: string
  member_count?: number
  created_at?: number
  join_policy?: string
  is_nsfw?: boolean
  primary_community_topic?: { topic_name?: string }
  rules?: { name?: string; description?: string }[]
  creator_results?: { result?: XUserResult | null }
  members_facepile_results?: { result?: XUserResult | null }[]
  custom_banner_media_results?: { result?: { media_info?: { original_img_url?: string } } }
  default_banner_media_results?: { result?: { media_info?: { original_img_url?: string } } }
}

export type XCommunityData = { community_results_by_rest_id?: { result?: XCommunityResult | null } | null }

export type XCommunityPostsData = Record<string, unknown>

// Any answer whose timeline is found by findTimeline (highlights, trends...).
export type XTimelineData = Record<string, unknown>
