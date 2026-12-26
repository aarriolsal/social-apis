// Sports: NBA and NFL games and the NFL standings, from X's sports pages.

import { ms } from './map'
import type { XNbaScheduleData, XNbaTeamsData, XNflScheduleData, XNflStandingsData } from './types'

const nflTeam = (
  team:
    | {
        rest_id?: string
        team_information?: {
          abbreviation?: string
          team_name?: string
          short_name?: string
          location?: string
          flag?: string
          light_mode_flag?: string
        }
      }
    | undefined,
) => ({
  id: team?.rest_id ?? null,
  abbreviation: team?.team_information?.abbreviation ?? null,
  name: team?.team_information?.team_name ?? null,
  logo_url: team?.team_information?.light_mode_flag ?? team?.team_information?.flag ?? null,
})

// Game status in the same words for every league.
const gameStatus = (status: string | undefined) => {
  const value = (status ?? '').toLowerCase()
  if (['completed', 'closed', 'complete', 'final'].includes(value)) return 'final'
  if (['scheduled', 'created'].includes(value)) return 'scheduled'
  if (!value) return null
  return 'live'
}

type NbaSummary = NonNullable<NonNullable<NonNullable<XNbaScheduleData['nba_schedule']>['games']>[number]['summary']>

// One side of an NBA game: its team, its logo (from the teams' list) and its points.
const nbaSide = (team: NbaSummary['home'], points: number | undefined, logos: Map<string | undefined, string | null>) => ({
  id: team?.team?.rest_id ?? null,
  abbreviation: team?.abbreviation ?? null,
  name: team?.name ?? null,
  logo_url: logos.get(team?.team?.rest_id) ?? null,
  points: points ?? team?.points ?? null,
  record: team?.record_wins != null ? `${team.record_wins}-${team.record_losses ?? 0}` : null,
})

export const mapNbaGames = ({ data, teams }: { data: XNbaScheduleData; teams: XNbaTeamsData | null }) => {
  const logos = new Map((teams?.nba_teams_v2?.teams ?? []).map((team) => [team.rest_id, team.info?.logo?.url ?? null]))
  return {
    league: 'NBA',
    games: (data.nba_schedule?.games ?? []).map((game) => {
      const summary: NbaSummary = game.summary ?? {}
      const side = (team: NbaSummary['home'], points: number | undefined) => nbaSide(team, points, logos)
      return {
        id: game.rest_id,
        starts_at: ms(summary.scheduled_ms),
        status: gameStatus(game.live?.status ?? summary.status),
        home: side(summary.home, game.live?.home_points),
        away: side(summary.away, game.live?.away_points),
      }
    }),
  }
}

export const mapNflGames = (data: XNflScheduleData) => ({
  league: 'NFL',
  games: (data.nfl_schedule?.games ?? []).map((game) => {
    const teams = game.basic_data?.teams ?? []
    const scores = game.score?.team_score_summaries
    const side = (score: { points?: number; team?: { rest_id?: string } } | undefined, fallback: number) => {
      const team = teams.find((item) => item.rest_id === score?.team?.rest_id) ?? teams[fallback]
      return { ...nflTeam(team), points: score?.points ?? null, record: null }
    }
    const start = game.basic_data?.start_time ? Date.parse(game.basic_data.start_time.replace(' +0000', 'Z').replace(' ', 'T')) : NaN
    return {
      id: game.rest_id,
      starts_at: Number.isNaN(start) ? null : new Date(start).toISOString(),
      status: gameStatus(game.score?.status),
      week: game.basic_data?.season_week ?? null,
      home: side(scores?.home_team, 0),
      away: side(scores?.away_team, 1),
    }
  }),
})

export const mapNflStandings = (data: XNflStandingsData) => ({
  league: 'NFL',
  teams: (data.nfl_standings ?? []).map((row) => ({
    ...nflTeam(row.team_id),
    // e.g. "Nfcwest" → "NFC West"
    division: row.division_alias
      ? row.division_alias.replace(
          /^(afc|nfc)(\w+)$/i,
          (_, conference: string, name: string) => `${conference.toUpperCase()} ${name[0].toUpperCase()}${name.slice(1)}`,
        )
      : null,
    division_rank: row.rank?.division ?? null,
    conference_rank: row.rank?.conference ?? null,
    clinched: row.rank?.clinched ?? null,
    wins: row.wins ?? 0,
    losses: row.losses ?? 0,
    ties: row.ties ?? 0,
    win_pct: row.win_pct ?? null,
    points_for: row.points_for ?? null,
    points_against: row.points_against ?? null,
  })),
})
