// Texts that come from the server (the API catalog, collectors, indexes): it writes them in
// Spanish, its documentation's language, and the web shows them in the app's language. The
// English ones are in locales/server.en.json, keyed by the Spanish text; packages/networks
// checks that every text of the catalogs has one.
import type { ApiEndpoint } from '@social-apis/core'
import en from '../locales/server.en.json'
import { language } from './i18n'

const ENGLISH: Record<string, string> = en

export const serverText = (text: string): string => (language() === 'en' ? (ENGLISH[text] ?? text) : text)

// An endpoint of a catalog with its texts in the app's language.
export const localEndpoint = (endpoint: ApiEndpoint): ApiEndpoint => ({
  ...endpoint,
  group: serverText(endpoint.group),
  summary: serverText(endpoint.summary),
  params: endpoint.params.map((param) => ({ ...param, description: serverText(param.description) })),
})
