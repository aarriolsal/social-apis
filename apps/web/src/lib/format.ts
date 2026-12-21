const compact = new Intl.NumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 })
const full = new Intl.NumberFormat('es')
const relative = new Intl.RelativeTimeFormat('es', { numeric: 'auto' })
const dateFormat = new Intl.DateTimeFormat('es', { dateStyle: 'long', timeStyle: 'short' })

export const formatCount = (value: number) => compact.format(value)
export const formatFullCount = (value: number) => full.format(value)
export const formatDate = (iso: string) => dateFormat.format(new Date(iso))

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
]

export const formatRelative = (iso: string) => {
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit)
  }
  return 'ahora'
}

// Turns what the user typed into the page that shows it:
// @user, #tag, a threads.com post or profile URL, or a plain search.
export const resolveThreadsInput = (input: string): string | null => {
  const value = input.trim()
  if (!value) return null

  const postUrl = value.match(/threads\.(?:com|net)\/@[\w.]+\/post\/([\w-]+)/)
  if (postUrl) return `/threads/post/${postUrl[1]}`

  const tagUrl = value.match(/threads\.(?:com|net)\/tag\/([^/?#\s]+)/)
  if (tagUrl) return `/threads/tag/${tagUrl[1]}`

  const profileUrl = value.match(/threads\.(?:com|net)\/@([\w.]+)/)
  if (profileUrl) return `/threads/@${profileUrl[1]}`

  if (/^@[\w.]+$/.test(value)) return `/threads/${value}`
  if (/^#\S+$/.test(value)) return `/threads/tag/${encodeURIComponent(value.slice(1))}`
  return `/threads/search?q=${encodeURIComponent(value)}`
}
