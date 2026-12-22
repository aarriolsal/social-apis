import { Link } from 'react-router'

export const NotFound = () => (
  <section className="home">
    <h1>Página no encontrada</h1>
    <p className="muted">
      <Link to="/">Volver al inicio</Link>
    </p>
  </section>
)
