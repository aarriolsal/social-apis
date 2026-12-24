// Shapes of the Relay results embedded in Instagram's logged-out pages
// (only the fields this package reads).

export type ImageCandidate = { url: string; width?: number; height?: number }
export type VideoVersion = { url: string; width?: number; height?: number; type?: number }

export type IgUserRef = {
  pk?: string
  id?: string
  username: string
  full_name?: string
  is_verified?: boolean
  profile_pic_url?: string
}

export type IgMedia = {
  __typename?: string
  pk: string
  code: string
  // 1 image, 2 video, 8 carousel
  media_type?: number
  product_type?: string
  taken_at?: number
  caption?: { text?: string | null } | null
  accessibility_caption?: string | null
  display_uri?: string | null
  original_width?: number
  original_height?: number
  image_versions2?: { candidates?: ImageCandidate[] } | null
  video_versions?: VideoVersion[] | null
  carousel_media?: IgMedia[] | null
  like_count?: number | null
  comment_count?: number | null
  play_count?: number | null
  like_and_view_counts_disabled?: boolean
  user?: IgUserRef | null
  location?: { pk?: string | number; name?: string; lat?: number | null; lng?: number | null } | null
  usertags?: { in?: { user?: IgUserRef | null }[] | null } | null
  coauthor_producers?: IgUserRef[] | null
  related_topic_pills?: { topic_id: string; topic_name: string }[] | null
  clips_metadata?: {
    music_info?: { music_asset_info?: { title?: string; display_artist?: string } } | null
    original_sound_info?: { original_audio_title?: string; ig_artist?: { username?: string } } | null
  } | null
}

export type Connection<T> = {
  edges?: { node: T }[]
  page_info?: { has_next_page?: boolean; end_cursor?: string | null }
}

export type IgUser = IgUserRef & {
  pk: string
  biography?: string
  is_private?: boolean
  follower_count?: number | null
  following_count?: number | null
  bio_links?: { title?: string; url: string }[]
  linked_fb_info?: { linked_fb_page?: { id: string; name: string } | null } | null
  show_text_post_app_badge?: boolean
  text_post_app_badge_label?: string | null
  pronouns?: string[]
  lox_highlights_connection?: Connection<{ id: string; title: string; cover_media_cropped_thumbnail_url?: string }>
  polaris_ordered_timeline_connection?: Connection<IgMedia>
  // Only its reels (the «Reels» tab).
  polaris_clips_connection?: Connection<IgMedia>
}

export type IgComment = {
  pk: string
  text: string
  created_at: number
  comment_like_count?: number | null
  child_comment_count?: number | null
  user?: IgUserRef | null
  // A GIF comment (it has no text then).
  giphy_media_info?: {
    first_party_cdn_proxied_images?: { fixed_height?: { url?: string } | null } | null
    images?: { fixed_height?: { url?: string } | null } | null
  } | null
}

export type IgCommentsResult = { xig_polaris_media?: { comments_connection?: Connection<IgComment> } | null }

export type IgProfileResult = { xig_user_by_username?: IgUser | null }

export type IgPostResult = {
  xig_polaris_media?: {
    if_not_gated_logged_out?: (IgMedia & { user?: IgUser | null }) | null
    comments_connection?: Connection<IgComment>
  } | null
}

export type IgChainingResult = {
  xig_logged_out_popular_search_reels_chaining_media_info?: Connection<IgMedia> | null
}

export type IgPopularResult = {
  xig_logged_out_popular_search_media_info?: Connection<IgMedia> | null
  popular_search_related_keywords_connection?: Connection<{ query_text: string; display_name?: string | null }> | null
  popular_search_keyword_description?: { plain_text?: string; source_uris?: string[] } | null
}

export type IgSimilarAccountsResult = { xdt_ayml_logged_out?: { users?: IgUserRef[] | null } | null }

export type IgReelsFeedResult = { xig_logged_out_reels_feed?: Connection<IgMedia> | null }

export type IgLocationInfo = {
  location_id: string
  name: string
  slug?: string | null
  category?: string | null
  media_count?: number | null
  lat?: number | null
  lng?: number | null
  phone?: string | null
  website?: string | null
  location_address?: string | null
  location_city?: string | null
  location_zip?: string | null
  price_range?: number | null
}

export type IgLocationResult = {
  xdt_location_get_web_info?: { native_location_data?: { location_info?: IgLocationInfo | null } | null } | null
}

export type IgLocationPostsResult = { xdt_location_get_web_info_tab?: Connection<IgMedia> | null }
