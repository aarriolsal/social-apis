import type { ReactNode } from 'react'

// Above this size the JSON is shown without colors, to keep the page responsive.
const HIGHLIGHT_LIMIT = 150_000
const TOKEN = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g

const highlight = (json: string): ReactNode[] => {
  const nodes: ReactNode[] = []
  let last = 0
  for (const match of json.matchAll(TOKEN)) {
    const index = match.index ?? 0
    if (index > last) nodes.push(json.slice(last, index))
    const [token, string, colon, literal] = match
    const kind = string ? (colon ? 'key' : 'string') : literal ? 'literal' : 'number'
    nodes.push(
      <span key={index} className={`json-${kind}`}>
        {string ?? token}
      </span>,
    )
    if (colon) nodes.push(colon)
    last = index + token.length
  }
  nodes.push(json.slice(last))
  return nodes
}

export const JsonView = ({ text }: { text: string }) => (
  <pre className="json-view">{text.length > HIGHLIGHT_LIMIT ? text : highlight(text)}</pre>
)
