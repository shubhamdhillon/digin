/* The seven-day strip and its squares. Used on Today, Journey and the week sheet. */
import { Art, Check } from './Art'
import { dayWords, markOf, type DayEval } from './score'
import { FAINT, ICON, INK } from './palette'

const LETTER = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

/** The mark for part of a day: a ~ wave, drawn in the text colour (the square sets it to --action) */
function Wave({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true">
      <path d="M2 9.2C3.6 6.4 5.6 6.2 8 8s4.4 1.6 6-1.2" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

export function DaySquare({ e, size = 'md', today = false }: { e: DayEval; size?: 'sm' | 'md' | 'lg'; today?: boolean }) {
  const px = { sm: 11, md: 17, lg: 24 }[size]
  let cls = 'sq'
  let inner: React.ReactNode = null
  // Every mark is a fill with a mark. The Zzz on solid only for a rest day that went to plan;
  // a rest day that went over gets the wave or the lightning like any day.
  switch (markOf(e)) {
    case 'full':
      cls += ' sq--full'
      inner = e.rest ? <Art name="zzz" color={INK} size={px} plain /> : <Check size={px - 1} />
      break
    case 'part':
      cls += ' sq--part'
      inner = <Wave size={px} />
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

export function WeekStrip({ days, today, onDay }: { days: DayEval[]; today: string; onDay?: (key: string) => void }) {
  return (
    <div className="strip" role="list">
      {days.map((e, i) => {
        const tappable = !!onDay && e.state !== 'future' && e.state !== 'before'
        return (
          <button
            key={e.key} role="listitem" className={`strip__day ${e.key === today ? 'is-today' : ''}`}
            disabled={!tappable} onClick={ev => { ev.stopPropagation(); if (tappable) onDay?.(e.key) }}
            aria-label={`${new Date(`${e.key}T00:00`).toLocaleDateString('en-GB', { weekday: 'long' })}, ${dayWords(e)}${e.rest ? ', rest day' : ''}`}
          >
            <DaySquare e={e} today={e.key === today} />
            <span>{LETTER[i]}</span>
          </button>
        )
      })}
    </div>
  )
}
