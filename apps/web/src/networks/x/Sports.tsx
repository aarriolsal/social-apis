import type { XGame, XGames, XStandings } from '@social-apis/x/api-types'
import { JsonLinks } from '../../components/JsonLinks'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { xApi } from './api'
import { useTab, type Tab } from '../../lib/useTab'
import { language } from '../../lib/i18n'

type View = 'nba' | 'nfl' | 'nfl-standings'

const VIEWS: Tab<View>[] = [
  { id: 'nba', label: 'NBA' },
  { id: 'nfl', label: 'NFL' },
  { id: 'nfl-standings', label: 'Clasificación NFL' },
]

const PATHS: Record<View, string> = { nba: xApi.nbaGames(), nfl: xApi.nflGames(), 'nfl-standings': xApi.nflStandings() }

const day = new Intl.DateTimeFormat(language(), { weekday: 'long', day: 'numeric', month: 'long' })
const time = new Intl.DateTimeFormat(language(), { hour: '2-digit', minute: '2-digit' })

const Team = ({ team, winner }: { team: XGame['home']; winner: boolean }) => (
  <div className={winner ? 'game-team winner' : 'game-team'}>
    {team.logo_url ? <img src={team.logo_url} alt="" loading="lazy" /> : <span className="game-logo-empty" />}
    <span className="game-team-name">
      <strong>{team.abbreviation}</strong>
      <small className="muted">
        {team.name}
        {team.record && ` · ${team.record}`}
      </small>
    </span>
    <span className="game-points">{team.points ?? ''}</span>
  </div>
)

const GameCard = ({ game }: { game: XGame }) => {
  const done = game.status === 'final'
  const awayWins = done && (game.away.points ?? 0) > (game.home.points ?? 0)
  const homeWins = done && (game.home.points ?? 0) > (game.away.points ?? 0)
  return (
    <li className="game-card">
      <span className={game.status === 'live' ? 'game-status live' : 'game-status'}>
        {game.status === 'live' ? '● En juego' : done ? 'Final' : game.starts_at ? time.format(new Date(game.starts_at)) : 'Por jugar'}
      </span>
      <Team team={game.away} winner={awayWins} />
      <Team team={game.home} winner={homeWins} />
    </li>
  )
}

const Games = ({ data }: { data: XGames }) => {
  if (!data.games.length) return <p className="hint">No hay partidos estos días.</p>
  const days = new Map<string, XGame[]>()
  for (const game of [...data.games].sort((a, b) => (a.starts_at ?? '').localeCompare(b.starts_at ?? ''))) {
    const key = game.starts_at ? day.format(new Date(game.starts_at)) : 'Sin fecha'
    days.set(key, [...(days.get(key) ?? []), game])
  }
  return (
    <>
      {[...days].map(([label, games]) => (
        <section key={label}>
          <h2 className="section-title game-day">{label}</h2>
          <ul className="game-grid">
            {games.map((game) => (
              <GameCard key={game.id} game={game} />
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}

const Standings = ({ data }: { data: XStandings }) => {
  const divisions = new Map<string, XStandings['teams']>()
  for (const team of data.teams) divisions.set(team.division ?? '—', [...(divisions.get(team.division ?? '—') ?? []), team])
  return (
    <div className="standings">
      {[...divisions]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([division, teams]) => (
          <table key={division} className="standings-table">
            <caption>{division}</caption>
            <thead>
              <tr>
                <th scope="col">Equipo</th>
                <th scope="col" title="Victorias">
                  G
                </th>
                <th scope="col" title="Derrotas">
                  P
                </th>
                <th scope="col" title="Empates">
                  E
                </th>
                <th scope="col" title="Porcentaje de victorias">
                  %
                </th>
                <th scope="col" title="Puntos a favor y en contra">
                  PF-PC
                </th>
              </tr>
            </thead>
            <tbody>
              {[...teams]
                .sort((a, b) => (a.division_rank ?? 9) - (b.division_rank ?? 9))
                .map((team) => (
                  <tr key={team.id}>
                    <th scope="row">
                      {team.logo_url && <img src={team.logo_url} alt="" loading="lazy" />}
                      {team.name}
                      {team.clinched && (
                        <small className="muted" title={`Clasificado: ${team.clinched}`}>
                          {' '}
                          ✓
                        </small>
                      )}
                    </th>
                    <td>{team.wins}</td>
                    <td>{team.losses}</td>
                    <td>{team.ties}</td>
                    <td>{team.win_pct != null ? team.win_pct.toFixed(3).replace(/^0/, '') : ''}</td>
                    <td className="muted">
                      {team.points_for}-{team.points_against}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        ))}
    </div>
  )
}

const GamesView = ({ path }: { path: string }) => {
  const games = useApi<XGames>(path)
  return (
    <Async state={games} rows={3}>
      {(data) => <Games data={data} />}
    </Async>
  )
}

const StandingsView = () => {
  const standings = useApi<XStandings>(xApi.nflStandings())
  return (
    <Async state={standings} rows={3}>
      {(data) => <Standings data={data} />}
    </Async>
  )
}

// Sports X follows without an account: NBA and NFL games around today, NFL standings.
export const XSportsPage = () => {
  const [view, setView] = useTab(VIEWS)
  return (
    <>
      <div className="tab-toolbar">
        <div className="chips" role="tablist" aria-label="Liga">
          {VIEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={view === item.id}
              className={view === item.id ? 'chip active' : 'chip'}
              onClick={() => setView(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="muted">Los datos deportivos que X enseña sin cuenta</span>
      </div>
      {view === 'nfl-standings' ? <StandingsView /> : <GamesView key={view} path={PATHS[view]} />}
      <JsonLinks paths={[PATHS[view]]} />
    </>
  )
}
