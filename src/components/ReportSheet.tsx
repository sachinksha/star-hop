import { useState } from 'react'
import { APP_VERSION, BUILD, REPO_URL, currentReportContext, telemetry } from '../telemetry'
import type { ReportCategory } from '../telemetry/telemetry'
import { Sheet } from './Sheet'

const CATEGORIES: { value: ReportCategory; label: string }[] = [
  { value: 'blocked', label: 'Something stopped me playing' },
  { value: 'wrong', label: 'Something looked wrong' },
  { value: 'idea', label: 'An idea' },
]

const GAME_PARTS = new Set(['game', 'record'])
const withoutGame = (context: Record<string, unknown>) => Object.fromEntries(Object.entries(context).filter(([key]) => !GAME_PARTS.has(key)))

type Sent = { state: 'idle' } | { state: 'sending' } | { state: 'sent'; id: number } | { state: 'failed' }

/** Sends a bug report or an idea, with the current game attached so it can be replayed. */
export function ReportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Report a problem">
      {open && <ReportForm />}
    </Sheet>
  )
}

function ReportForm() {
  const [context] = useState(() => currentReportContext())
  const hasGame = 'game' in context
  const [category, setCategory] = useState<ReportCategory>('wrong')
  const [message, setMessage] = useState('')
  const [contact, setContact] = useState('')
  const [attachGame, setAttachGame] = useState(true)
  const [sent, setSent] = useState<Sent>({ state: 'idle' })

  const issueUrl = `${REPO_URL}/issues/new?${new URLSearchParams({ title: message.split('\n')[0]!.slice(0, 80), body: `${message}\n\nVersion ${APP_VERSION} (${BUILD})` }).toString()}`

  if (sent.state === 'sent') return <p role="status">Thank you. It was sent as report #{sent.id}.</p>

  return (
    <form
      className="info-sheet report-form"
      onSubmit={(e) => {
        e.preventDefault()
        setSent({ state: 'sending' })
        void telemetry()
          .report({ category, message, contact, context: attachGame ? context : withoutGame(context) })
          .then((result) => setSent(result.ok ? { state: 'sent', id: result.id } : { state: 'failed' }))
      }}
    >
      <fieldset>
        <legend>What is it?</legend>
        {CATEGORIES.map(({ value, label }) => (
          <label key={value} className="info-toggle">
            <input type="radio" name="category" checked={category === value} onChange={() => setCategory(value)} />
            {label}
          </label>
        ))}
      </fieldset>
      <label className="report-field">
        What happened?
        <textarea required rows={4} maxLength={4000} value={message} onChange={(e) => setMessage(e.target.value)} />
      </label>
      <label className="report-field">
        Email or GitHub name, if you’d like a reply (optional)
        <input type="text" maxLength={200} value={contact} onChange={(e) => setContact(e.target.value)} />
      </label>
      {hasGame && (
        <label className="info-toggle">
          <input type="checkbox" checked={attachGame} onChange={(e) => setAttachGame(e.target.checked)} />
          Attach this game (its start and moves, without names), so it can be replayed
        </label>
      )}
      <p className="info-note">Also sent: the game’s version, your browser and screen size, your last 30 actions here, and recent errors.</p>
      {sent.state === 'failed' && (
        <p className="report-error" role="alert">
          It couldn’t be sent.{' '}
          <a href={issueUrl} target="_blank" rel="noopener noreferrer">
            Open a GitHub issue instead
          </a>
          .
        </p>
      )}
      <button type="submit" className="primary" disabled={sent.state === 'sending' || message.trim() === ''}>
        {sent.state === 'sending' ? 'Sending…' : 'Send'}
      </button>
    </form>
  )
}
