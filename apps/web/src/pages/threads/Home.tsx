import { Link } from 'react-router'

const EXAMPLES = [
  { to: '/threads/@zuck', title: '@zuck', text: 'Perfil, hilos, respuestas, multimedia, reposts e intereses' },
  { to: '/threads/tag/otan', title: '#otan', text: 'Contadores del tag, hilos destacados y perfiles' },
  { to: '/threads/post/DhJACmWiP3Y', title: 'Un post', text: 'El post, sus respuestas, los posts a los que responde y relacionados' },
  { to: '/threads/search?q=inteligencia%20artificial', title: '«inteligencia artificial»', text: 'Búsqueda de hilos y perfiles' },
]

export const ThreadsHome = () => (
  <section className="home">
    <h1>Threads</h1>
    <p className="muted">
      Escribe arriba un <code>@usuario</code>, un <code>#tag</code>, el enlace de un post o cualquier texto. O empieza por un
      ejemplo:
    </p>
    <div className="example-grid">
      {EXAMPLES.map((example) => (
        <Link key={example.to} to={example.to} className="example-card">
          <strong>{example.title}</strong>
          <span>{example.text}</span>
        </Link>
      ))}
    </div>
  </section>
)
