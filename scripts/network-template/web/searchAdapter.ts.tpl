import type { __PASCAL__SearchUsers } from '@social-apis/__ID__/api-types'
import { apiGet } from '../../lib/api'
import type { SearchAdapter, Suggestion } from '../../lib/search'
import { __CAMEL__Api } from './api'
import { resolve__PASCAL__Input, resolve__PASCAL__Link } from './links'

// Its search box: a pasted link opens; otherwise, the profiles whose name matches.
export const __CAMEL__Search: SearchAdapter = {
  placeholder: '@usuario o enlace de __HOST__…',
  resolve: resolve__PASCAL__Input,
  resolveLink: resolve__PASCAL__Link,
  suggest: async (input, signal) => {
    const value = input.trim()
    const link = resolve__PASCAL__Link(value)
    if (link) return [{ id: `link:${link}`, kind: 'post', label: 'Abrir enlace', sublabel: value, path: link }]
    if (value.replace(/^@/, '').length < 2) return []
    const data = await apiGet<__PASCAL__SearchUsers>(__CAMEL__Api.searchUsers(value), signal).catch(() => null)
    return (data?.users ?? []).map(
      (user): Suggestion => ({
        id: `profile:${user.username}`,
        kind: 'profile',
        label: user.username,
        sublabel: user.name ?? undefined,
        image: user.avatar_url,
        path: `/__ID__/@${user.username}`,
      }),
    )
  },
}
