// The game's analytics events, read from the game store: when a game starts, ends or is left
// unfinished. Raw facts only (seats, bot styles, who finished where, how long it took);
// questions like "do hunters or teams win more?" are answered later by queries in game-telemetry.
// Nothing here changes the game: it only watches the stores.

import { BOT_VERSION } from '../game/bot'
import type { GameAction, GameState, Player } from '../game/types'
import { useGameStore, type GameStoreState } from '../store/gameStore'
import { useOnlineStore, type Role } from '../store/onlineStore'
import { hash } from './telemetry'
import { APP_ID, setPageState, setReportContext, telemetry, track } from './index'

/** bots: one person with bots on this device. local: several people sharing this device. online: anyone joined from elsewhere. */
export type Mode = 'bots' | 'local' | 'online'

export interface GameInfo {
  gameId: string
  mode: Mode
  role: Role
  /** This device's seat (its first person, for a shared device), or null if it has none. */
  seat: number | null
  /** When this page first saw the game (for a resumed game, when it was resumed). */
  startedAt: number
  resumed: boolean
}

/** Share of finished bot games whose whole record (start and actions) is sent, so they can be replayed. */
export const RECORD_SAMPLE = 0.2
/** Records bigger than this are not sent. */
const MAX_RECORD_CHARS = 60_000

/** Where a local game's id and start time are kept, so a refresh resumes the same game id. */
const CURRENT_KEY = `${APP_ID}:telemetry-game`

/** Marbles a player has brought home: a rough measure of how far along they are. */
export const homeCount = (player: Player): number => player.marbles.filter((m) => m.spot.kind === 'home').length

export function modeOf(state: GameState, role: Role): Mode {
  if (role !== 'local' || state.players.some((p) => p.remote)) return 'online'
  return state.players.filter((p) => p.kind === 'human').length > 1 ? 'local' : 'bots'
}

/** The start of the game with the names people typed removed, for sending. */
export function anonymous(initial: GameState): GameState {
  return { ...initial, events: [], players: initial.players.map((p, i) => ({ ...p, name: `P${i + 1}` })) }
}

const startKey = (initial: GameState): string => {
  const text = JSON.stringify(anonymous(initial))
  return hash(text) + hash(`${text}/${APP_ID}`)
}

/** Seat index per winner, in finishing order. */
const winnerSeats = (state: GameState): number[] => state.winners.map((c) => state.players.findIndex((p) => p.color === c))

export function gameStartData(initial: GameState, actions: readonly GameAction[], info: GameInfo): Record<string, unknown> {
  return {
    gameId: info.gameId,
    mode: info.mode,
    role: info.role,
    seat: info.seat,
    players: initial.players.length,
    humans: initial.players.filter((p) => p.kind === 'human').length,
    colors: initial.players.map((p) => p.color),
    bots: initial.players.map((p) => p.bot?.persona ?? null),
    teams: initial.players.map((p) => p.team),
    rules: initial.rules,
    botVersion: BOT_VERSION,
    resumed: info.resumed,
    moves: actions.length,
  }
}

export function gameEndData(state: GameState, actions: readonly GameAction[], info: GameInfo, now: number): Record<string, unknown> {
  const winners = winnerSeats(state)
  return {
    gameId: info.gameId,
    mode: info.mode,
    seat: info.seat,
    winners,
    winnerTeams: winners.map((i) => state.players[i]?.team ?? null),
    // What sat in each finishing place: a person, or the bot style (bots can take over a person's seat).
    winnerKinds: winners.map((i) => state.players[i]?.bot?.persona ?? 'person'),
    seatRank: info.seat === null ? null : (state.players[info.seat]?.finishRank ?? null),
    early: actions.at(-1)?.type === 'end',
    takeovers: actions.filter((a) => a.type === 'takeover').length,
    progress: state.players.map(homeCount),
    rolls: actions.filter((a) => a.type === 'roll').length,
    moves: actions.length,
    durationMs: now - info.startedAt,
    resumed: info.resumed,
  }
}

export function leaveData(state: GameState, actions: readonly GameAction[], info: GameInfo, now: number): Record<string, unknown> {
  return {
    gameId: info.gameId,
    mode: info.mode,
    role: info.role,
    seat: info.seat,
    phase: state.phase,
    finished: state.winners.length,
    progress: state.players.map(homeCount),
    rolls: actions.filter((a) => a.type === 'roll').length,
    moves: actions.length,
    durationMs: now - info.startedAt,
  }
}

function readCurrent(): { key: string; id: string; startedAt: number } | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(CURRENT_KEY) ?? 'null') as unknown
    if (v && typeof v === 'object' && 'key' in v && 'id' in v && 'startedAt' in v) return v as { key: string; id: string; startedAt: number }
  } catch {
    // Unreadable: a fresh id.
  }
  return null
}

function writeCurrent(value: { key: string; id: string; startedAt: number }): void {
  try {
    window.localStorage.setItem(CURRENT_KEY, JSON.stringify(value))
  } catch {
    // Not kept: a refresh gives the game a new id.
  }
}

const randomId = (): string => {
  const bytes = new Uint8Array(9)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('')
}

/** This device's seat: a guest's colour, the seat marked `you`, or the first person not playing from elsewhere. */
function ownSeat(state: GameState, role: Role, ownColor: string | null): number | null {
  if (ownColor) {
    const i = state.players.findIndex((p) => p.color === ownColor)
    if (i >= 0 || role === 'guest') return i < 0 ? null : i
  }
  const i = state.players.findIndex((p) => p.kind === 'human' && !p.remote)
  return i < 0 ? null : i
}

interface Watched {
  initial: GameState
  info: GameInfo
  ended: boolean
}

/**
 * Watches the stores and reports each game's start, end, or unfinished leave.
 * Call once at start-up; returns a function that stops watching.
 */
export function watchGames(now: () => number = Date.now, random: () => number = Math.random): () => void {
  let current: Watched | null = null

  const pageFor = (s: GameStoreState): void => {
    if (current && s.game) {
      setPageState({ screen: 'game', mode: current.info.mode, gameId: current.info.gameId, phase: s.game.phase, moves: s.actions.length, finished: s.game.winners.length })
      return
    }
    const role = useOnlineStore.getState().role
    setPageState({ screen: role === 'host' ? 'lobby' : role === 'guest' ? 'join' : 'setup' })
  }

  const leave = (s: Pick<GameStoreState, 'game' | 'actions'>, w: Watched): void => {
    if (!w.ended && s.game) {
      track('game_leave', leaveData(s.game, s.actions, w.info, now()))
      void telemetry().flush()
    }
  }

  const begin = (s: GameStoreState): void => {
    const initial = s.initial!
    const online = useOnlineStore.getState()
    const role = online.role
    const key = startKey(initial)
    const mode = modeOf(initial, role)
    let id: string
    let startedAt = now()
    // A refresh mid-game resumes it with its actions already there.
    let resumed = s.actions.length > 0
    if (mode === 'online') {
      // Every device in an online game has the same start, so they all report the same id.
      id = `o${key}`
    } else {
      const saved = readCurrent()
      if (saved && saved.key === key && resumed) {
        id = saved.id
        startedAt = saved.startedAt
      } else {
        id = randomId()
        resumed = false
      }
      writeCurrent({ key, id, startedAt })
    }
    const info: GameInfo = { gameId: id, mode, role, seat: ownSeat(initial, role, role === 'guest' ? (online.guest?.getView().color ?? null) : (s.configs?.find((c) => c.you)?.color ?? null)), startedAt, resumed }
    current = { initial, info, ended: s.game?.phase === 'gameOver' }
    track('game_start', gameStartData(initial, s.actions, info))
    setReportContext(() => {
      const g = useGameStore.getState()
      const w = current
      if (!w || !g.game) return {}
      return {
        game: { gameId: w.info.gameId, mode: w.info.mode, role: w.info.role, seat: w.info.seat, phase: g.game.phase, currentIndex: g.game.currentIndex, moves: g.actions.length },
        record: { initial: anonymous(w.initial), actions: g.actions },
      }
    })
  }

  const end = (s: GameStoreState, w: Watched): void => {
    w.ended = true
    track('game_end', gameEndData(s.game!, s.actions, w.info, now()))
    if (w.info.mode === 'bots' && random() < RECORD_SAMPLE) {
      const record = { gameId: w.info.gameId, initial: anonymous(w.initial), actions: s.actions }
      if (JSON.stringify(record).length <= MAX_RECORD_CHARS) track('game_record', record)
    }
    void telemetry().flush()
  }

  const onChange = (s: GameStoreState, prev: GameStoreState | null): void => {
    try {
      if (s.initial !== current?.initial) {
        // A guest receives the host's game again on every reconnect: same start, same game.
        const same = current && s.initial && startKey(s.initial) === startKey(current.initial)
        if (same) current!.initial = s.initial!
        else {
          if (current && prev) leave(prev, current)
          current = null
          setReportContext(null)
          if (s.initial) begin(s)
        }
      }
      if (current && !current.ended && s.game?.phase === 'gameOver') end(s, current)
      pageFor(s)
    } catch {
      // Analytics must never break the game.
    }
  }

  onChange(useGameStore.getState(), null)
  const stopGame = useGameStore.subscribe((s, prev) => onChange(s, prev))
  const stopOnline = useOnlineStore.subscribe(() => pageFor(useGameStore.getState()))
  return () => {
    stopGame()
    stopOnline()
  }
}
