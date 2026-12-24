// What __NAME__ answers, as far as this package reads it. An example: write here the shape of
// its real answers.
export type Raw__PASCAL__User = {
  id: string
  username: string
  display_name: string | null
  note: string | null
  avatar: string | null
  followers_count: number | null
  url: string
}

export type Raw__PASCAL__Media = {
  type: 'photo' | 'video'
  url: string
  preview_url: string | null
  width: number | null
  height: number | null
}

export type Raw__PASCAL__Post = {
  id: string
  url: string
  created_at: string | null
  content: string
  account: Raw__PASCAL__User
  media: Raw__PASCAL__Media[]
  likes: number | null
  replies: number | null
}
