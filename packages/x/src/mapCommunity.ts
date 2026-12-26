// An X community: its page, and its posts (all, or those with photos or videos).
import { required } from '@social-apis/core'
import { X_BASE_URL } from './consts'
import { findTimeline, isoDate, mapUserRef, timelineTweets } from './map'
import type { XCommunityData, XCommunityPostsData, XCommunityResult, XTimelineData } from './types'

const bannerOf = (community: XCommunityResult) =>
  community.custom_banner_media_results?.result?.media_info?.original_img_url ??
  community.default_banner_media_results?.result?.media_info?.original_img_url ??
  null

export const mapCommunity = (data: XCommunityData) => {
  const community = required(data.community_results_by_rest_id?.result, 'community_results_by_rest_id.result')
  return {
    id: community.rest_id,
    name: community.name ?? '',
    url: `${X_BASE_URL}/i/communities/${community.rest_id}`,
    description: community.description ?? '',
    question: community.question ?? null,
    topic: community.primary_community_topic?.topic_name ?? null,
    members: community.member_count ?? null,
    created_at: isoDate(community.created_at),
    is_open: community.join_policy === 'Open',
    is_nsfw: community.is_nsfw ?? false,
    banner_url: bannerOf(community),
    creator: mapUserRef(community.creator_results?.result),
    member_sample: (community.members_facepile_results ?? []).map((member) => mapUserRef(member.result)).filter((user) => user != null),
    rules: (community.rules ?? []).map((rule) => ({ name: rule.name ?? '', description: rule.description ?? null })),
  }
}

export const mapCommunityPosts = ({ id, data }: { id: string; data: XCommunityPostsData }) => ({
  id,
  posts: timelineTweets(findTimeline(data)).posts,
})

// A community's latest posts with photos or videos.
export const mapCommunityMedia = ({ id, data }: { id: string; data: XTimelineData }) => ({
  id,
  posts: timelineTweets(findTimeline(data)).posts,
})
