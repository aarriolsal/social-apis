import { fetchUser, USERNAME_PATTERN } from './fetch'
import type { XUserData } from './types'

// @names to try for what was typed: as is, and without spaces or with underscores.
export const usernameCandidates = (query: string) => {
  const value = query.trim().replace(/^@/, '')
  const words = value.split(/\s+/).filter(Boolean)
  const candidates = [value, words.join(''), words.join('_')]
  return [...new Set(candidates.filter((candidate) => USERNAME_PATTERN.test(candidate)).map((candidate) => candidate.toLowerCase()))]
}

// X has no search logged out: this checks which candidate @names exist.
export const searchUsers = async ({ query }: { query: string }) => {
  const found = await Promise.all(usernameCandidates(query).map((username) => fetchUser({ username }).catch(() => null)))
  const users: XUserData[] = []
  for (const user of found) {
    const id = user?.user_result_by_screen_name?.result?.rest_id
    if (user && !users.some((known) => known.user_result_by_screen_name?.result?.rest_id === id)) users.push(user)
  }
  return users
}
