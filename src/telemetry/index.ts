// Star Hop's analytics: the shared client (telemetry.ts, copied from
// https://github.com/sachinksha/game-telemetry) set up for this app. The README's
// "Analytics and bug reports" section says what is collected; game-telemetry's
// docs/schema.md lists every event.
//
// Off unless an endpoint is configured (VITE_TELEMETRY_URL, or the default below
// in production builds), and off in tests, automated browsers, for players who
// opt out, and for browsers that ask not to be tracked.

import { createTelemetry, type EventData, type Telemetry } from './telemetry'

export const APP_ID = 'star-hop'
export const APP_VERSION: string = import.meta.env.APP_VERSION ?? '0.0.0'
export const BUILD: string = import.meta.env.BUILD ?? 'dev'
export const REPO_URL = 'https://github.com/sachinksha/star-hop'

/** The shared collector (game-telemetry on Cloudflare). Production builds only, so development never mixes into real data. */
const DEFAULT_ENDPOINT = 'https://game-telemetry.game-telemetry.workers.dev'
export const TELEMETRY_URL: string = import.meta.env.VITE_TELEMETRY_URL ?? (import.meta.env.PROD ? DEFAULT_ENDPOINT : '')

/** What the player is looking at: sent when the tab is hidden (app_hidden) and attached to bug reports. */
export type PageState =
  | { screen: 'setup' | 'lobby' | 'join' }
  | { screen: 'game'; mode: string; gameId: string; phase: string; moves: number; finished: number }

let page: PageState = { screen: 'setup' }
/** Extra context for a bug report from the game on screen. */
let reportContext: (() => EventData) | null = null

export function setPageState(state: PageState): void {
  page = state
}

export function setReportContext(provide: (() => EventData) | null): void {
  reportContext = provide
}

export function currentReportContext(): EventData {
  try {
    return { page, ...reportContext?.() }
  } catch {
    return { page }
  }
}

let instance: Telemetry | null = null

/** The app's one telemetry client, made on first use. */
export function telemetry(): Telemetry {
  instance ??= createTelemetry({
    endpoint: TELEMETRY_URL,
    app: APP_ID,
    appVersion: APP_VERSION,
    build: BUILD,
    pageState: () => ({ ...page }),
  })
  return instance
}

export function track(type: string, data?: EventData): void {
  try {
    telemetry().track(type, data)
  } catch {
    // Analytics must never break the game.
  }
}

/** Adds ?ref=star-hop to links to other projects, so their analytics can see where players came from. */
export function withRef(url: string): string {
  try {
    const u = new URL(url)
    if (u.hostname === 'github.com') return url
    u.searchParams.set('ref', APP_ID)
    return u.toString()
  } catch {
    return url
  }
}
