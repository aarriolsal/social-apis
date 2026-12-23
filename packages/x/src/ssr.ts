// The new x.com web renders the first page of some views (search) on its server: the
// answer of the GraphQL query comes inside the HTML, not as a request the page makes.
// It is streamed into scripts as `$R[n]={kind:0,value:"<the JSON, as a JS string>"}`.

const START = /\$R\[\d+\]=\{kind:0,value:"/g

const ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', '0': '\0' }

// The JS string literal starting at `from` (after its opening quote), decoded; and where it ends.
const readString = (text: string, from: number): { value: string; end: number } | null => {
  let value = ''
  for (let at = from; at < text.length; at++) {
    const char = text[at]
    if (char === '"') return { value, end: at }
    if (char !== '\\') {
      value += char
      continue
    }
    const next = text[++at]
    if (next === 'x') {
      value += String.fromCharCode(parseInt(text.slice(at + 1, at + 3), 16))
      at += 2
    } else if (next === 'u' && text[at + 1] === '{') {
      const close = text.indexOf('}', at)
      value += String.fromCodePoint(parseInt(text.slice(at + 2, close), 16))
      at = close
    } else if (next === 'u') {
      value += String.fromCharCode(parseInt(text.slice(at + 1, at + 5), 16))
      at += 4
    } else value += ESCAPES[next] ?? next
  }
  return null
}

// Every JSON answer streamed into the page's HTML (those that parse).
export const ssrResponses = (html: string): unknown[] => {
  const found: unknown[] = []
  for (const match of html.matchAll(START)) {
    const literal = readString(html, match.index + match[0].length)
    if (!literal) continue
    try {
      found.push(JSON.parse(literal.value))
    } catch {
      // Not JSON: something else the page streams.
    }
  }
  return found
}
