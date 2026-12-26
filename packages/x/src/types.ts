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
  type: 'photo' | 'video' | 'animated_gif' | (string & {})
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
    in_reply_to_status_id_str?: string | null
    // A repost: the original post, inside.
    retweeted_status_results?: { result?: XTweetResult | null } | null
    in_reply_to_screen_name?: string | null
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
  // The post it replies to, and its author (the new web's shape).
  reply_to_results?: { rest_id?: string } | null
  reply_to_user_results?: { result?: { core?: { screen_name?: string } } | null } | null
  mention_entities?: { screen_name?: string }[]
  views?: { count?: string }
  card?: XCard | null
  quoted_tweet_results?: { result?: XTweetResult | null } | null
  // When the post publishes an article (its text is then only the intro).
  article?: { article_results?: { result?: XArticle | null } | null } | null
}

type XApiImage = { media_info?: { original_img_url?: string; original_img_width?: number; original_img_height?: number } }

// An article (Draft.js content: blocks of text with ranges pointing to entities).
export type XArticle = {
  rest_id?: string
  title?: string
  preview_text?: string
  cover_media_results?: { result?: XApiImage | null } | null
  metadata?: { first_published_at_secs?: number; modified_at_secs?: number }
  media_entities?: ({ media_id?: string } & XApiImage)[]
  content_state?: {
    blocks?: {
      key: string
      text: string
      type: string
      entity_ranges?: { key: number; offset: number; length: number }[]
      inline_style_ranges?: { style: string; offset: number; length: number }[]
    }[]
    entity_map?: { key: string; value: { type: string; data: { url?: string; media_items?: { media_id?: string }[]; tweetId?: string } } }[]
  }
}

export type XTimelineEntry = { entry_id: string; content: Record<string, unknown> }

export type XTimelineInstruction = {
  __typename: string
  entries?: XTimelineEntry[]
  entry?: XTimelineEntry
  // TimelineAddToModule: more items for a module of an earlier page (a profile's media grid).
  module_items?: { item?: unknown }[]
  moduleItems?: { item?: unknown }[]
}

export type XTimeline = { instructions?: XTimelineInstruction[] }

export type XUserData = { user_result_by_screen_name?: { result?: XUserResult | null } | null }

export type XUserPostsData = {
  // Each tab has its own timeline (profile_user_originals_timeline, …_replies_timeline…).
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

export type XArticleData = { tweet_result_by_rest_id?: { result?: XTweetResult | null } | null }

type XSpaceUser = {
  avatar_url?: string
  display_name?: string
  twitter_screen_name?: string
  is_verified?: boolean
  user_results?: { rest_id?: string; result?: XUserResult | null }
}

export type XSpaceData = {
  audio_space_by_rest_id?: {
    rest_id?: string
    metadata?: {
      title?: string
      state?: string
      start?: number
      scheduled_start?: number
      ended_at?: number | string
      total_live_listeners?: number
      total_replay_watched?: number
      is_space_available_for_replay?: boolean
      creator_results?: { result?: XUserResult | null }
      participants?: { admins?: XSpaceUser[]; speakers?: XSpaceUser[]; listeners?: XSpaceUser[]; total?: number }
    }
  } | null
}

// /1.1/broadcasts/show.json
export type XBroadcast = {
  id: string
  media_key?: string
  status?: string
  state?: string
  twitter_user_id?: string
  tweet_id?: string
  user_display_name?: string
  username?: string
  profile_image_url?: string
  total_watching?: string
  total_watched?: string
  start_ms?: string
  scheduled_start_ms?: string
  end_ms?: string
  width?: number
  height?: number
  available_for_replay?: boolean
  image_url?: string
  image_url_medium?: string
  pre_live_slate_url?: string
}
export type XBroadcastShow = { broadcasts?: Record<string, XBroadcast> }
export type XLiveStream = { source?: { location?: string; noRedirectPlaybackUrl?: string; status?: string; streamType?: string } }

type XSportsTeam = {
  rest_id?: string
  team_information?: {
    abbreviation?: string
    team_name?: string
    short_name?: string
    location?: string
    flag?: string
    light_mode_flag?: string
  }
}

export type XNbaScheduleData = {
  nba_schedule?: {
    games?: {
      rest_id: string
      live?: { status?: string; home_points?: number; away_points?: number }
      summary?: {
        status?: string
        scheduled_ms?: string
        went_to_overtime?: boolean
        home?: {
          abbreviation?: string
          name?: string
          points?: number
          record_wins?: number
          record_losses?: number
          team?: { rest_id?: string }
        }
        away?: {
          abbreviation?: string
          name?: string
          points?: number
          record_wins?: number
          record_losses?: number
          team?: { rest_id?: string }
        }
      }
    }[]
  }
}

export type XNflScheduleData = {
  nfl_schedule?: {
    games?: {
      rest_id: string
      basic_data?: { season_type?: string; season_week?: number; start_time?: string; teams?: XSportsTeam[] }
      score?: {
        status?: string
        quarter?: number
        clock?: string
        team_score_summaries?: {
          home_team?: { points?: number; team?: { rest_id?: string } }
          away_team?: { points?: number; team?: { rest_id?: string } }
        }
      }
    }[]
  }
}

export type XNflStandingsData = {
  nfl_standings?: {
    division_alias?: string
    wins?: number
    losses?: number
    ties?: number
    win_pct?: number
    points_for?: number
    points_against?: number
    rank?: { clinched?: string; conference?: number; division?: number }
    team_id?: XSportsTeam
  }[]
}

export type XNbaTeamsData = { nba_teams_v2?: { teams?: { rest_id?: string; info?: { logo?: { url?: string } } }[] } }
