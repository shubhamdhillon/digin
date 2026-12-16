/*
  "Add Dig In to your home screen", on Today once something has been logged.
  Never shown once installed or on a laptop. Closing it hides it for 3 days.

  Android with the browser's own install pop-up: one button that opens it.
  Android without it (some browsers never offer it): the browser-menu steps.
  iPhone in Safari: the Share → Add to Home Screen steps.
  iPhone in another browser: only Safari can add it, so it says to open it there.
*/
import { useEffect, useState } from 'react'
import { canPromptInstall, isDesktop, isInstalled, isIOS, isIOSNotSafari, justInstalled, onInstallChange, promptInstall } from '../lib/device'

const DISMISSED = 'digin.installCard.dismissedAt'
const WAIT = 3 * 24 * 3600_000

function dismissedRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISSED))
    return !!at && Date.now() - at < WAIT
  } catch { return false }
}
function rememberDismissed() {
  try { localStorage.setItem(DISMISSED, String(Date.now())) } catch { /* ignore */ }
}

const Dots = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="3" cy="8" r=".6" /><circle cx="8" cy="8" r=".6" /><circle cx="13" cy="8" r=".6" /></svg>
)
const Menu = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h7" /></svg>
)
const Share = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 10V2M5 4.5 8 1.5l3 3M4 7H3v8h10V7h-1" /></svg>
)

function IPhoneSteps() {
  return (
    <ol className="install-steps">
      <li className="install-step"><span className="install-step__num">1</span>
        <span>Tap <span className="chip"><Menu /></span> at the left of the address bar, then <b>Share</b> <span className="chip"><Share /></span>
          <span className="install-step__small">Don't see it? Share is under <span className="chip"><Dots /></span> on some iPhones.</span></span></li>
      <li className="install-step"><span className="install-step__num">2</span>
        <span>Scroll down, tap <span className="chip">Add to Home Screen</span></span></li>
      <li className="install-step"><span className="install-step__num">3</span>
        <span>Tap <b>Add</b>, then open Dig In from your home screen
          <span className="install-step__small">You'll sign in once more there. Your plan and log come with you.</span></span></li>
    </ol>
  )
}

function AndroidSteps() {
  return (
    <ol className="install-steps">
      <li className="install-step"><span className="install-step__num">1</span>
        <span>Open your browser menu <span className="chip"><Dots /></span></span></li>
      <li className="install-step"><span className="install-step__num">2</span>
        <span>Tap <span className="chip">Install app</span> or <span className="chip">Add to Home screen</span></span></li>
    </ol>
  )
}

export function InstallCard({ logged }: { logged: boolean }) {
  const [hidden, setHidden] = useState(() => isInstalled() || isDesktop() || dismissedRecently())
  const [canPrompt, setCanPrompt] = useState(canPromptInstall)
  const [open, setOpen] = useState(false)

  // The pop-up can become available after Today opens, and installing from it hides the card
  useEffect(() => onInstallChange(() => {
    setCanPrompt(canPromptInstall())
    if (justInstalled()) setHidden(true)
  }), [])

  if (hidden || !logged) return null

  const close = () => { rememberDismissed(); setHidden(true) }
  async function install() {
    const yes = await promptInstall()
    // Saying no counts as closing it: the browser won't offer its pop-up again for a while anyway
    if (!yes) rememberDismissed()
    setHidden(true)
  }

  const ios = isIOS()
  const notSafari = isIOSNotSafari()
  const line = notSafari
    ? 'Open this page in Safari to add it. Only Safari can on iPhone.'
    : 'It opens full screen, like any other app.'

  return (
    <section className="install-card" aria-label="Add Dig In to your home screen">
      <img className="install-card__icon" src="/pwa-192.png" alt="" />
      <div className="install-card__body">
        <h2 className="install-card__title">Add Dig In to your home screen</h2>
        <p className="install-card__line">{line}</p>
        {!notSafari && (
          ios || !canPrompt
            ? !open && <button className="install-card__button" onClick={() => setOpen(true)}>Show me how</button>
            : <button className="install-card__button" onClick={install}>Add to home screen</button>
        )}
      </div>
      <button className="install-card__close" aria-label="Not now" onClick={close}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
      </button>
      {open && <div className="install-card__steps">{ios ? <IPhoneSteps /> : <AndroidSteps />}</div>}
    </section>
  )
}
