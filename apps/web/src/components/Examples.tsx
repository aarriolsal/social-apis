import { Link } from 'react-router'

// Examples of what can be opened in a network, for its «Para ti» while nothing is followed.
export const Examples = ({ examples }: { examples: { to: string; label: string }[] }) => (
  <ul className="chips examples-start" aria-label="Ejemplos">
    {examples.map((example) => (
      <li key={example.to}>
        <Link to={example.to} className="chip">
          {example.label}
        </Link>
      </li>
    ))}
  </ul>
)
