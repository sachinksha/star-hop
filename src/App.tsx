import { useEffect, useState } from 'react'
import { GameScreen } from './components/GameScreen'
import { HostLobby } from './components/HostLobby'
import { JoinScreen } from './components/JoinScreen'
import { MoreProjects } from './components/MoreProjects'
import { PrivacySheet } from './components/PrivacySheet'
import { ReportSheet } from './components/ReportSheet'
import { Sheet } from './components/Sheet'
import { SetupScreen } from './components/SetupScreen'
import { useStarHopGame } from './hooks/useStarHopGame'
import { parseInvite } from './net/invite'
import { useGameStore } from './store/gameStore'
import { useOnlineStore } from './store/onlineStore'

const PROFILE_URL = 'https://github.com/sachinksha'
const REPO_URL = `${PROFILE_URL}/star-hop`

/**
 * Chooses the screen from the stores. A game in progress wins, keyed by
 * session so a new game remounts all timing state. Otherwise: the join screen
 * for a guest, the lobby for a host, or setup.
 */
export default function App() {
  const game = useGameStore((s) => s.game)
  const session = useGameStore((s) => s.session)
  const start = useGameStore((s) => s.start)
  const lastConfigs = useGameStore((s) => s.lastConfigs)
  const localGame = useGameStore((s) => s.configs !== null)
  const role = useOnlineStore((s) => s.role)
  const connecting = useOnlineStore((s) => s.connecting)
  const onlineError = useOnlineStore((s) => s.error)
  const startHosting = useOnlineStore((s) => s.startHosting)
  const openInvite = useOnlineStore((s) => s.openInvite)
  const [sheet, setSheet] = useState<'privacy' | 'report' | 'projects' | null>(null)

  // An invite link opens the join screen.
  useEffect(() => {
    const invite = parseInvite(window.location.hash)
    if (invite) openInvite(invite)
  }, [openInvite])

  let screen
  // Opening an invite link shows the join screen even over a saved local game
  // (which stays saved); a guest's game comes from the host and has no local seats.
  if (game && !(role === 'guest' && localGame)) screen = <GameSession key={session} />
  else if (role === 'guest') screen = <JoinScreen />
  else if (role === 'host') screen = <HostLobby />
  else
    screen = (
      <>
        <SetupScreen
          onStart={(configs, online) => (online ? void startHosting(configs) : start(configs))}
          initial={lastConfigs}
          busy={connecting}
          error={onlineError}
        />
        <MoreProjects />
      </>
    )

  return (
    <>
      <main className="app">
        {screen}
      </main>
      <footer className="site-footer">
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
          Source on GitHub
        </a>
        <span aria-hidden="true">·</span>
        <span>
          Made by{' '}
          <a href={PROFILE_URL} target="_blank" rel="noopener noreferrer">
            @sachinksha
          </a>
        </span>
        <span aria-hidden="true">·</span>
        <span>GPL-3.0</span>
        <span aria-hidden="true">·</span>
        <button type="button" className="footer-link" onClick={() => setSheet('projects')}>
          More by Sachin
        </button>
        <span aria-hidden="true">·</span>
        <button type="button" className="footer-link" onClick={() => setSheet('report')}>
          Report a problem
        </button>
        <span aria-hidden="true">·</span>
        <button type="button" className="footer-link" onClick={() => setSheet('privacy')}>
          Privacy
        </button>
      </footer>
      <ReportSheet open={sheet === 'report'} onClose={() => setSheet(null)} />
      <PrivacySheet open={sheet === 'privacy'} onClose={() => setSheet(null)} />
      <Sheet open={sheet === 'projects'} onClose={() => setSheet(null)} title="More by Sachin">
        {sheet === 'projects' && <MoreProjects place="footer" heading={false} />}
      </Sheet>
    </>
  )
}

function GameSession() {
  const hop = useStarHopGame()
  return <GameScreen hop={hop} />
}
