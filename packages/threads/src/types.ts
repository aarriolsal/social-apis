export type ThreadsGraphQLError = {
  message:      string;
  severity?:    string;
  code?:        number;
  summary?:     string;
  description?: string;
}

export type ThreadsGraphQLResponse<TData = unknown> = {
  data?:       TData | null;
  errors?:     ThreadsGraphQLError[];
  extensions?: Extensions;
}

// BarcelonaProfilePageDirectQuery
export type ThreadsUserProfileResponse = ThreadsGraphQLResponse<{
  user: User | null;
}>

// BarcelonaUserDialogByUsernameQuery
export type ThreadsUserByUsernameResponse = ThreadsGraphQLResponse<{
  user: Pick<User, 'username' | 'pk' | 'profile_pic_url'> | null;
}>

// BarcelonaProfileThreadsTabDirectQuery / BarcelonaProfileRepliesTabDirectQuery
export type ThreadsMediaDataResponse = ThreadsGraphQLResponse<{
  mediaData: { edges: { node: ThreadItems }[]; page_info?: unknown } | null;
}>

// BarcelonaPostPageDirectRepliesRefetchQuery: each edge is a reply chain, the
// direct reply first.
export type ThreadsPostRepliesResponse = ThreadsGraphQLResponse<{
  media: {
    text_post_app_info: {
      direct_replies: { edges: { node: { posts: { edges: { node: Post }[] } } }[] } | null;
    } | null;
  } | null;
}>

// BarcelonaSearchResultsQuery (search and tag pages)
export type ThreadsSearchPostsResponse = ThreadsGraphQLResponse<{
  searchResults: {
    edges: { node: { thread: { id: string; thread_items: { post: Post }[] } } }[];
    page_info?: unknown;
    inform_module?: unknown;
  } | null;
}>

// BarcelonaSearchUserResultsQuery (search and tag pages)
export type ThreadsSearchProfilesResponse = ThreadsGraphQLResponse<{
  searchResults: {
    edges: { node: SearchUser }[];
    page_info?: unknown;
  } | null;
}>

// BarcelonaTagsUtilsQuery
export type ThreadsTagValidationResponse = ThreadsGraphQLResponse<{
  xdt_text_app_tags_validate: { is_valid: boolean; is_sensitive: boolean } | null;
}>

export type SearchUser = {
  pk:              string;
  username:        string;
  full_name:       string;
  biography:       string | null;
  is_verified:     boolean;
  profile_pic_url: string;
}

export type ImageCandidate = {
  url:    string;
  width:  number;
  height: number;
}

export type MediaItem = {
  // 1 image, 2 video, 8 carousel, 19 text only
  media_type:      number;
  image_versions2: { candidates: ImageCandidate[] } | null;
  video_versions:  { url: string; width?: number; height?: number }[] | null;
  original_width:  number | null;
  original_height: number | null;
}

export type Post = MediaItem & {
  pk:                 string;
  code:               string;
  permalink:          string | null;
  taken_at:           number;
  like_count:         number | null;
  detected_language:  string | null;
  caption:            { text: string } | null;
  carousel_media:     MediaItem[] | null;
  user: {
    pk:              string;
    username:        string;
    is_verified:     boolean;
    profile_pic_url: string;
  };
  text_post_app_info: {
    direct_reply_count: number | null;
    repost_count:       number | null;
    quote_count:        number | null;
    reshare_count:      number | null;
    link_preview_attachment: { url: string; raw_url?: string; display_url?: string; title?: string; image_url?: string } | null;
    share_info?: { reposted_post: Post | null } | null;
  } | null;
}

export type ThreadItems = { thread_items: { post: Post }[] }

// BarcelonaPostPageTargetQuery
export type ThreadsPostResponse = ThreadsGraphQLResponse<{
  media: Post | null;
}>

// BarcelonaPostPageUpwardQuery: containing_thread.posts goes from the root post
// down to the direct parent of the requested post.
export type ThreadsPostParentsResponse = ThreadsGraphQLResponse<{
  media: {
    text_post_app_info: {
      reply_level: number | null;
      containing_thread: { posts: { edges: { node: Post }[] } | null } | null;
    } | null;
  } | null;
}>

// BarcelonaLoggedOutLazyRelatedPostsQuery
export type ThreadsPostRelatedResponse = ThreadsGraphQLResponse<{
  media: { logged_out_related_threads: ThreadItems[] | null } | null;
}>

// BarcelonaProfileUserInterestsDialogUserQuery
export type ThreadsUserInterestsResponse = ThreadsGraphQLResponse<{
  user: {
    pk: string;
    profile_tags: {
      edges: {
        node: {
          id: string;
          name: string;
          display_name: string;
          is_community: boolean;
          tag_cluster_name: string | null;
        };
      }[];
    } | null;
  } | null;
}>

// BarcelonaProfileUserLinksDialogQuery
export type ThreadsUserLinksResponse = ThreadsGraphQLResponse<{
  user: {
    pk: string;
    bio_links: { url: string; title: string | null; is_verified: boolean; link_id: string }[] | null;
  } | null;
}>

export type User = {
  text_post_app_is_private:       boolean;
  profile_pic_url:                string;
  username:                       string;
  hd_profile_pic_versions:        HDProfilePicVersion[] | null;
  is_verified:                    boolean;
  biography:                      string;
  follower_count:                 number;
  profile_context_facepile_users: unknown[] | null;
  bio_links:                      BioLink[] | null;
  pk:                             string;
  full_name:                      string;
  id:                             string | null;
}

export type BioLink = {
  url: string;
}

export type HDProfilePicVersion = {
  height: number;
  url:    string;
  width:  number;
}

export type Extensions = {
  is_final: boolean;
}

// useBarcelonaTagsSearchGraphQLDataSourceWWWQuery (tag autocomplete)
export type ThreadsSearchTagsResponse = ThreadsGraphQLResponse<{
  xdt_text_app_tags_search: {
    edges: { node: { entity: { id: string; display_text: string } } }[];
  } | null;
}>
