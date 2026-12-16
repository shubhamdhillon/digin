import { useEffect, useState } from 'react'
import Wordmark from '../components/Wordmark'

const SEEN_KEY = 'disc.splashSeen'

function hasSeenSplash() {
  try { return localStorage.getItem(SEEN_KEY) === '1' } catch { return false }
}

/*
  Splash: the name alone on a flat lavender screen. He is asleep (flat eyes),
  then wakes into his locked-in face and holds.
  Then the screen zooms straight through the name: it pulls back a touch,
  rushes past, and the lavender clears to show the welcome screen already
  waiting underneath. Returning visits get a shorter hold.
*/
export default function Splash({ onDone, onLeave, toWelcome }:
  { onDone: () => void; onLeave: (welcomeNext: boolean) => void; toWelcome: () => boolean }) {
  const [short] = useState(hasSeenSplash)
  const [shut, setShut] = useState(true)
  const [leaving, setLeaving] = useState<'' | 'zoom' | 'fade'>('')

  useEffect(() => {
    try { localStorage.setItem(SEEN_KEY, '1') } catch { /* private mode: play full every time */ }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const open = reduce ? 0 : short ? 140 : 380
    const total = reduce ? 700 : short ? 560 : 1150
    let done = 0
    const eyes = window.setTimeout(() => setShut(false), open)
    const leave = window.setTimeout(() => {
      const welcomeNext = toWelcome()
      onLeave(welcomeNext)
      const zoom = welcomeNext && !reduce
      setLeaving(zoom ? 'zoom' : 'fade')
      done = window.setTimeout(onDone, zoom ? 560 : 300)
    }, total)
    return () => { clearTimeout(eyes); clearTimeout(leave); clearTimeout(done) }
  }, [short, onDone, onLeave, toWelcome])

  return (
    <div className={`splash${leaving ? ` is-leaving is-${leaving}` : ''}`}>
      <div className="splash__mark"><Wordmark mood={shut ? 'sleepy' : 'locked'} idle={false} /></div>
    </div>
  )
}
