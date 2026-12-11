import { useState } from 'react'
import { telemetry } from '../telemetry'
import { Sheet } from './Sheet'

/** What the game collects, and the switch to stop it. */
export function PrivacySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Privacy">
      {open && <PrivacyContent />}
    </Sheet>
  )
}

function PrivacyContent() {
  const client = telemetry()
  const [optedOut, setOptedOut] = useState(client.optedOut)
  const reason = client.offReason

  return (
    <div className="info-sheet">
      <p>
        To learn how the game is played and to find bugs, Star Hop sends anonymous usage data: the seats, teams and bot styles you pick, how games end and how long
        they take, when a game is left unfinished, errors, your browser and screen size, and your country.
      </p>
      <p>
        It never sends the names you type, uses no cookies or accounts, and doesn’t keep your IP address (the country is read from it and the address
        dropped). A random number stored in this browser tells visits apart. The data is kept on Cloudflare and used only to improve these games.
      </p>
      {reason === 'no-endpoint' ? (
        <p className="info-note">This copy of the game doesn’t collect anything.</p>
      ) : reason === 'browser-signal' ? (
        <p className="info-note">Your browser asks sites not to track you, so nothing is collected.</p>
      ) : (
        <label className="info-toggle">
          <input
            type="checkbox"
            checked={!optedOut}
            onChange={(e) => {
              client.setOptOut(!e.target.checked)
              setOptedOut(!e.target.checked)
            }}
          />
          Share anonymous usage data
        </label>
      )}
      <p className="info-note">Bug reports you send yourself are always sent, with what the report form lists.</p>
    </div>
  )
}
