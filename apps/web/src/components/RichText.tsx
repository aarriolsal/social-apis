import { Link } from 'react-router'

const TOKEN = /(https?:\/\/[^\s]+|@[\w.]+|#[\p{L}\p{N}_]+)/gu

export type TextLinks = {
  mention: (username: string) => string
  tag: (tag: string) => string
}

const THREADS_LINKS: TextLinks = {
  mention: (username) => `/threads/@${username}`,
  tag: (tag) => `/threads/tag/${encodeURIComponent(tag)}`,
}

// Post text with clickable links, @mentions and #tags (`links` says where those go).
export const RichText = ({ text, links = THREADS_LINKS }: { text: string; links?: TextLinks }) => {
  const parts = text.split(TOKEN)

  return (
    <p className="rich-text">
      {parts.map((part, index) => {
        if (index % 2 === 0) return part
        if (part.startsWith('@')) {
          return (
            <Link key={index} to={links.mention(part.slice(1).replace(/\.$/, ''))}>
              {part}
            </Link>
          )
        }
        if (part.startsWith('#')) {
          return (
            <Link key={index} to={links.tag(part.slice(1))}>
              {part}
            </Link>
          )
        }
        return (
          <a key={index} href={part} target="_blank" rel="noreferrer noopener">
            {part.replace(/^https?:\/\/(www\.)?/, '')}
          </a>
        )
      })}
    </p>
  )
}
