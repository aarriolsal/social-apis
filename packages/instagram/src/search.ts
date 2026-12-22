// Profile search. Instagram has none for logged-out visitors (its search page asks to
// log in and the old /web/search/topsearch/ is gone), but every Threads account is
// an Instagram account with the same username, and Threads' profile search works
// logged out. So profiles are searched on Threads and linked to Instagram
// (mapped by mapSearchUsers in ./map). Only people with a Threads profile are found.

import { fetchSearchProfiles, mapSearchProfiles } from '@social-apis/threads'

export const searchUsers = ({ query }: { query: string }) => fetchSearchProfiles({ query: query.trim().replace(/^@/, '') })

export const searchUserProfiles = (query: string, response: Awaited<ReturnType<typeof searchUsers>>) =>
  mapSearchProfiles({ query, response }).profiles
