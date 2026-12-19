import { useEffect, useState, type CSSProperties } from 'react'
import Wordmark, { type Look, type Mood } from '../components/Wordmark'
import bowl from '../assets/welcome/bowl.webp'
import bottle from '../assets/welcome/bottle.webp'
import dumbbell from '../assets/welcome/dumbbell.webp'
import flag from '../assets/welcome/flag.webp'

/* The picture: what the app looks after, gathered in one group.
   Each thing is placed by its centre in a 390 x 320 box, back to front.
   They all burst out from the middle of the picture in one move; `at` staggers them slightly. */
const CENTRE = { x: 205, y: 190 }
const THINGS = [
  { name: 'flag', src: flag, x: 237.7, y: 77.6, w: 101.2, turn: 4, at: 330 },
  { name: 'bottle', src: bottle, x: 310.3, y: 156.8, w: 92.4, turn: 6, at: 110 },
  { name: 'bowl', src: bowl, x: 215.7, y: 203, w: 184.8, turn: 0, at: 0 },
  { name: 'dumbbell', src: dumbbell, x: 105.7, y: 222.8, w: 165, turn: 6, at: 60 },
]
/* The splash takes this long to clear enough to see through */
const REVEAL = 260

export default function Welcome({ notice, onStart, onSignIn }: { notice?: string; onStart: () => void; onSignIn: () => void }) {
  const [mood, setMood] = useState<Mood>('locked')
  const [look, setLook] = useState<Look>('ahead')
  const [settled, setSettled] = useState(false)

  // Wide-eyed as the picture bursts out, back to locked in as it settles,
  // then one glance down at the button so you know where to go
  useEffect(() => {
    const at = (ms: number, f: () => void) => window.setTimeout(f, ms)
    const t = [
      at(REVEAL, () => setMood('wow')),
      at(REVEAL + 820, () => setMood('locked')),
      at(REVEAL + 1900, () => setLook('down')),
      at(REVEAL + 2650, () => { setLook('ahead'); setSettled(true) }),
    ]
    return () => t.forEach(clearTimeout)
  }, [])

  // After that his eyes follow your finger
  useEffect(() => {
    if (!settled || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let back = 0
    const follow = (e: PointerEvent) => {
      const dx = e.clientX - window.innerWidth / 2, dy = e.clientY - 110
      setLook(Math.abs(dx) > Math.abs(dy) * 0.8 ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down')
      clearTimeout(back)
      back = window.setTimeout(() => setLook('ahead'), 900)
    }
    window.addEventListener('pointerdown', follow)
    window.addEventListener('pointermove', follow)
    return () => { window.removeEventListener('pointerdown', follow); window.removeEventListener('pointermove', follow); clearTimeout(back) }
  }, [settled])

  return (
    <main className="welcome">
      <div className="welcome__mark"><Wordmark mood={mood} look={look} idle={settled} /></div>
      <div className="welcome__art" aria-hidden="true">
        {THINGS.map(t => (
          <div
            key={t.name}
            className={`welcome__thing welcome__thing--${t.name}`}
            style={{
              left: `${t.x / 3.9}%`, top: `${t.y / 3.2}%`, width: `${t.w / 3.9}%`,
              '--turn': `${t.turn}deg`, '--d': `${REVEAL + t.at}ms`,
              '--from-x': `${(CENTRE.x - t.x) / 3.9}cqw`, '--from-y': `${(CENTRE.y - t.y) / 3.9}cqw`,
            } as CSSProperties}
          >
            <div className="welcome__float"><img src={t.src} alt="" draggable={false} /></div>
          </div>
        ))}
      </div>
      <div className="welcome__footer">
        <h1 className="welcome__title">Give your goal a finish date</h1>
        <p className="welcome__sub">Your food and training, planned and kept</p>
        {notice && <p className="welcome__notice" role="status">{notice}</p>}
        <button className="button" onClick={onStart}>Start my journey</button>
        <button className="button button--quiet welcome__second" onClick={onSignIn}>I already have an account</button>
        <p className="welcome__legal"><a href="/privacy">Privacy</a><span aria-hidden="true"> · </span><a href="/terms">Terms</a></p>
      </div>
    </main>
  )
}
