import type { ExplorerEntry } from '../lib/explorer'

// The path with its :params highlighted (or, once given, their values).
export const PathLine = ({ entry, values }: { entry: ExplorerEntry; values?: Record<string, string> }) => (
  <code className="explorer-path">
    <span className="muted">{entry.basePath}</span>
    {entry.endpoint.path.split(/(:\w+)/).map((part, index) =>
      part.startsWith(':') ? (
        <span key={index} className="path-param">
          {values?.[part.slice(1)] || part}
        </span>
      ) : (
        part
      ),
    )}
  </code>
)
