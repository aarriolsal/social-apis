import { useState } from 'react'
import type { TikTokProfile } from '@social-apis/tiktok/api-types'
import { Avatar } from '../../components/Avatar'
import { useApi } from '../../lib/api'
import { tiktokApi } from './api'
import { inOrder, useProfileStories, type Story } from './stories'
import { StoryGrid, StoryViewer } from './Stories'
import { t } from '../../lib/i18n'

// Its picture: with today's stories, TikTok's ring around it, and a click plays them.
export const StoryAvatar = ({ profile, size }: { profile: TikTokProfile; size: number }) => {
  const { today } = useProfileStories(profile.username, profile.has_stories)
  const [open, setOpen] = useState(false)
  const picture = <Avatar src={profile.avatar_url} name={profile.username} size={size} />
  if (!today.length) return picture
  return (
    <>
      <button
        type="button"
        className="story-ring"
        onClick={() => setOpen(true)}
        aria-label={t('tiktok.todayStories', { username: profile.username })}
      >
        {picture}
      </button>
      {open && <StoryViewer stories={inOrder(today)} start={0} onClose={() => setOpen(false)} />}
    </>
  )
}

// «Historias»: today's and the kept ones, newest first; the viewer plays them as posted, from
// the one chosen.
export const StoriesTab = ({ username }: { username: string }) => {
  const profile = useApi<TikTokProfile>(tiktokApi.user(username))
  const { all } = useProfileStories(username, profile.status === 'success' && profile.data.has_stories)
  const [viewer, setViewer] = useState<{ stories: Story[]; start: number } | null>(null)
  return (
    <>
      <StoryGrid
        stories={all}
        onOpen={(start) => {
          const played = inOrder(all)
          setViewer({ stories: played, start: played.findIndex((story) => story.id === all[start].id) })
        }}
      />
      {viewer && <StoryViewer key={viewer.start} stories={viewer.stories} start={viewer.start} onClose={() => setViewer(null)} />}
    </>
  )
}
