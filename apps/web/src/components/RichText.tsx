import { Link } from 'react-router'

const TOKEN = /(https?:\/\/[^\s]+|@[\w.]+|#[\p{L}\p{N}_]+)/gu

// Post text with clickable links, @mentions and #tags.
export const RichText = ({ text }: { text: string }) => {
  const parts = text.split(TOKEN)

  return (
    <p className="rich-text">
      {parts.map((part, index) => {
        if (index % 2 === 0) return part
        if (part.startsWith('@')) {
          return (
            <Link key={index} to={`/threads/${part.replace(/\.$/, '')}`}>
              {part}
            </Link>
          )
        }
        if (part.startsWith('#')) {
          return (
            <Link key={index} to={`/threads/tag/${encodeURIComponent(part.slice(1))}`}>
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
