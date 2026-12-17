/* The seven-day strip and its squares. Used on Today, Journey and the week sheet. */
import { Art, Check } from './Art'
import type { DayEval } from './score'
import { FAINT, ICON, INK } from './palette'

const LETTER = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

export function DaySquare({ e, size = 'md', today = false }: { e: DayEval; size?: 'sm' | 'md' | 'lg'; today?: boolean }) {
  const px = { sm: 11, md: 17, lg: 24 }[size]
  let cls = 'sq'
  let inner: React.ReactNode = null
  // Today shows its result as soon as everything is logged, not only after midnight
  const state = e.state === 'open' && e.complete ? e.settled : e.state
  switch (state) {
    case 'full':
      cls += ' sq--full'
      inner = e.rest ? <Art name="zzz" color={INK} size={px} plain /> : <Check size={px - 1} />
      break
    case 'part':
      cls += ' sq--part'
      inner = e.rest ? <Art name="zzz" color={INK} size={px} plain /> : null
      break
    case 'off':
      cls += ' sq--off'
      inner = <Art name="lightning" color={ICON.offDay} size={px + 2} />
      break
    case 'none':
      cls += ' sq--none'
      inner = <b className="sq__dash" />
      break
    case 'open':
      cls += ' sq--open'
      inner = e.rest ? <Art name="zzz" color={FAINT} size={px} plain /> : null
      break
    case 'future':
      cls += ' sq--future'
      inner = e.rest ? <Art name="zzz" color={FAINT} size={px} plain /> : null
      break
    default:
      cls += ' sq--before'
  }
  if (today) cls += ' sq--today'
  return <i className={`${cls} sq--${size}`} aria-hidden="true">{inner}</i>
}

const STATE_WORD: Record<DayEval['state'], string> = {
  full: 'a full day', part: 'part of a day', off: 'cost you', none: 'nothing logged', open: 'today', future: 'still ahead', before: 'before you started',
}

export function WeekStrip({ days, today, onDay }: { days: DayEval[]; today: string; onDay?: (key: string) => void }) {
  return (
    <div className="strip" role="list">
      {days.map((e, i) => {
        const tappable = !!onDay && e.state !== 'future' && e.state !== 'before'
        return (
          <button
            key={e.key} role="listitem" className={`strip__day ${e.key === today ? 'is-today' : ''}`}
            disabled={!tappable} onClick={ev => { ev.stopPropagation(); if (tappable) onDay?.(e.key) }}
            aria-label={`${new Date(`${e.key}T00:00`).toLocaleDateString('en-GB', { weekday: 'long' })}, ${STATE_WORD[e.state]}${e.rest ? ', rest day' : ''}`}
          >
            <DaySquare e={e} today={e.key === today} />
            <span>{LETTER[i]}</span>
          </button>
        )
      })}
    </div>
  )
}
