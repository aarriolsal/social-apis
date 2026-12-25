import type { XGame, XGames, XStandings } from '@social-apis/x/api-types'
import { JsonLinks } from '../../components/JsonLinks'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { xApi } from './api'
import { useTab, type Tab } from '../../lib/useTab'
import { language, t } from '../../lib/i18n'

type View = 'nba' | 'nfl' | 'nfl-standings'

const VIEWS: Tab<View>[] = [
  { id: 'nba', label: 'NBA' },
  { id: 'nfl', label: 'NFL' },
  { id: 'nfl-standings', label: t('x.nflStandings') },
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
        {game.status === 'live'
          ? t('x.inPlay')
          : done
            ? t('x.final')
            : game.starts_at
              ? time.format(new Date(game.starts_at))
              : t('x.toPlay')}
      </span>
      <Team team={game.away} winner={awayWins} />
      <Team team={game.home} winner={homeWins} />
    </li>
  )
}

const Games = ({ data }: { data: XGames }) => {
  if (!data.games.length) return <p className="hint">{t('x.noGames')}</p>
  const days = new Map<string, XGame[]>()
  for (const game of [...data.games].sort((a, b) => (a.starts_at ?? '').localeCompare(b.starts_at ?? ''))) {
    const key = game.starts_at ? day.format(new Date(game.starts_at)) : t('x.noDate')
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
                <th scope="col">{t('x.team')}</th>
                <th scope="col" title={t('x.wins')}>
                  {t('x.winsShort')}
                </th>
                <th scope="col" title={t('x.losses')}>
                  {t('x.lossesShort')}
                </th>
                <th scope="col" title={t('x.ties')}>
                  {t('x.tiesShort')}
                </th>
                <th scope="col" title={t('x.winPct')}>
                  %
                </th>
                <th scope="col" title={t('x.points')}>
                  {t('x.pointsShort')}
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
        <div className="chips" role="tablist" aria-label={t('x.league')}>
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
        <span className="muted">{t('x.sportsIntro')}</span>
      </div>
      {view === 'nfl-standings' ? <StandingsView /> : <GamesView key={view} path={PATHS[view]} />}
      <JsonLinks paths={[PATHS[view]]} />
    </>
  )
}
