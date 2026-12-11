import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useGameStore } from '../store/gameStore'
import type { PlayerConfig } from '../game/types'

const tracked: { type: string; data: Record<string, unknown> }[] = []

vi.mock('./index', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./index')>()),
  track: (type: string, data: Record<string, unknown>) => tracked.push({ type, data }),
  telemetry: () => ({ flush: () => Promise.resolve() }),
}))

const { anonymous, modeOf, watchGames } = await import('./gameEvents')
const { currentReportContext } = await import('./index')

const SOLO: PlayerConfig[] = [
  { color: 'red', kind: 'human', name: 'Asha', you: true },
  { color: 'green', kind: 'bot' },
]
const SHARED: PlayerConfig[] = [
  { color: 'red', kind: 'human', name: 'Asha' },
  { color: 'green', kind: 'human', name: 'Ravi' },
]

const types = () => tracked.map((t) => t.type)
const last = (type: string) => tracked.filter((t) => t.type === type).at(-1)!.data

let stop: () => void
let clock = 1_000

beforeEach(() => {
  tracked.length = 0
  window.localStorage.clear()
  useGameStore.getState().abort()
  clock = 1_000
  stop = watchGames(() => clock, () => 0)
})

afterEach(() => {
  stop()
  useGameStore.getState().abort()
})

describe('game telemetry', () => {
  it('reports a bot game from start to finish, with a sampled record', () => {
    useGameStore.getState().start(SOLO)
    expect(last('game_start')).toMatchObject({ mode: 'bots', role: 'local', seat: 0, players: 2, humans: 1, colors: ['red', 'green'], resumed: false, moves: 0 })
    expect((last('game_start').bots as unknown[])[0]).toBeNull()
    expect(typeof (last('game_start').bots as unknown[])[1]).toBe('string')

    clock = 61_000
    useGameStore.getState().record({ type: 'roll', value: 3, actor: 'human' })
    expect(useGameStore.getState().actions).toHaveLength(1)
    useGameStore.getState().record({ type: 'end', actor: 'human' })

    expect(types()).toEqual(['game_start', 'game_end', 'game_record'])
    const end = last('game_end')
    expect(end).toMatchObject({ mode: 'bots', seat: 0, early: true, durationMs: 60_000, rolls: 1, moves: 2, takeovers: 0 })
    expect(end.gameId).toBe(last('game_start').gameId)
    expect((end.winners as number[]).length).toBe(2)
    expect(typeof end.seatRank).toBe('number')
  })

  it('reports a game left unfinished, and not again once a new one starts', () => {
    useGameStore.getState().start(SOLO)
    const id = last('game_start').gameId
    useGameStore.getState().record({ type: 'roll', value: 6, actor: 'human' })
    clock = 31_000
    useGameStore.getState().abort()
    expect(last('game_leave')).toMatchObject({ gameId: id, mode: 'bots', moves: 1, rolls: 1, durationMs: 30_000, finished: 0 })

    useGameStore.getState().start(SOLO)
    expect(last('game_start').gameId).not.toBe(id)
    expect(types().filter((t) => t === 'game_leave')).toHaveLength(1)
  })

  it('calls a shared device "local" and never sends typed names', () => {
    useGameStore.getState().start(SHARED)
    expect(last('game_start')).toMatchObject({ mode: 'local', humans: 2 })
    expect(JSON.stringify(tracked)).not.toMatch(/Asha|Ravi/)
    useGameStore.getState().record({ type: 'end', actor: 'human' })
    // Only bot games send their record.
    expect(types()).toEqual(['game_start', 'game_end'])
    expect(JSON.stringify(currentReportContext())).not.toMatch(/Asha|Ravi/)
  })

  it('keeps the game id when a refresh resumes the game', () => {
    useGameStore.getState().start(SOLO)
    useGameStore.getState().record({ type: 'roll', value: 2, actor: 'human' })
    const id = last('game_start').gameId
    const { initial, actions } = useGameStore.getState()
    stop()

    // A new page: the store loads the save, then watching starts.
    tracked.length = 0
    useGameStore.setState({ initial: null })
    useGameStore.setState({ initial, actions })
    clock = 5_000
    stop = watchGames(() => clock, () => 0)
    expect(last('game_start')).toMatchObject({ gameId: id, resumed: true, moves: 1 })
  })

  it('attaches the game to bug reports', () => {
    useGameStore.getState().start(SOLO)
    const context = currentReportContext() as { page: { screen: string }; game: { mode: string }; record: { initial: unknown; actions: unknown[] } }
    expect(context.page.screen).toBe('game')
    expect(context.game.mode).toBe('bots')
    expect(context.record.actions).toEqual([])
  })

  it('records teams, and the seat this device chose as its own', () => {
    useGameStore.getState().start([
      { color: 'red', kind: 'bot', team: 0 },
      { color: 'green', kind: 'human', name: 'Asha', team: 1, you: true },
      { color: 'yellow', kind: 'bot', team: 0 },
      { color: 'blue', kind: 'bot', team: 1 },
    ])
    const start = last('game_start')
    const { players } = useGameStore.getState().initial!
    expect(start.seat).toBe(players.findIndex((p) => p.color === 'green'))
    expect(start.teams).toEqual(players.map((p) => p.team))
    expect(new Set(start.teams as number[])).toEqual(new Set([0, 1]))

    useGameStore.getState().record({ type: 'end', actor: 'human' })
    const end = last('game_end')
    expect(end.winnerTeams).toEqual((end.winners as number[]).map((i) => players[i]!.team))
  })

  it('sorts setups into modes', () => {
    const state = useGameStore.getState()
    state.start(SOLO)
    const game = useGameStore.getState().initial!
    expect(modeOf(game, 'local')).toBe('bots')
    expect(modeOf(game, 'host')).toBe('online')
    expect(modeOf({ ...game, players: game.players.map((p) => ({ ...p, remote: p.kind === 'human' })) }, 'local')).toBe('online')
    expect(anonymous(game).players.map((p) => p.name)).toEqual(['P1', 'P2'])
  })
})
