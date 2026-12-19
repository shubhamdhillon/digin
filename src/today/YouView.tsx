/* You: his plan's three numbers, his setup answers as rows, feedback and sign out. Opens from the round button on Today and Journey. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import BackButton from '../components/BackButton'
import type { Answers } from '../onboarding/answers'
import { fmtLitres } from '../onboarding/plan'
import bowl from '../assets/welcome/bowl.webp'
import dumbbell from '../assets/you/dumbbell-coral.webp'
import bottle from '../assets/you/bottle-sky.webp'
import iTarget from '@phosphor-icons/core/assets/regular/target.svg?raw'
import iFlag from '@phosphor-icons/core/assets/regular/flag-pennant.svg?raw'
import iCalendar from '@phosphor-icons/core/assets/regular/calendar-blank.svg?raw'
import iScales from '@phosphor-icons/core/assets/regular/scales.svg?raw'
import iRuler from '@phosphor-icons/core/assets/regular/ruler.svg?raw'
import iCake from '@phosphor-icons/core/assets/regular/cake.svg?raw'
import iSex from '@phosphor-icons/core/assets/regular/gender-intersex.svg?raw'
import iSun from '@phosphor-icons/core/assets/regular/sun-horizon.svg?raw'
import iBriefcase from '@phosphor-icons/core/assets/regular/briefcase.svg?raw'
import iClock from '@phosphor-icons/core/assets/regular/clock.svg?raw'
import iChair from '@phosphor-icons/core/assets/regular/office-chair.svg?raw'
import iFeet from '@phosphor-icons/core/assets/regular/footprints.svg?raw'
import iBarbell from '@phosphor-icons/core/assets/regular/barbell.svg?raw'
import iPin from '@phosphor-icons/core/assets/regular/map-pin.svg?raw'
import iWeigh from '@phosphor-icons/core/assets/regular/calendar-check.svg?raw'
import iChat from '@phosphor-icons/core/assets/regular/chat-circle-text.svg?raw'
import iSignOut from '@phosphor-icons/core/assets/regular/sign-out.svg?raw'
import iUser from '@phosphor-icons/core/assets/regular/user.svg?raw'
import iGauge from '@phosphor-icons/core/assets/regular/gauge.svg?raw'
import iStartOver from '@phosphor-icons/core/assets/regular/arrow-counter-clockwise.svg?raw'
import iBin from '@phosphor-icons/core/assets/regular/trash.svg?raw'
import { NavRow } from './kit'
import { applies, GROUPS, planNumbers, ROWS, rowValue, VERSION, type RowId, type Tile } from './you'

const inner = (raw: string) => raw.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
/** A plain line icon in the text colour of where it sits (grey on the rows) */
export function Line({ raw }: { raw: string }) {
  return <svg className="you-icon" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" dangerouslySetInnerHTML={{ __html: inner(raw) }} />
}

const ICONS: Record<RowId, string> = {
  goal: iTarget, target: iFlag, pace: iGauge, date: iCalendar,
  weight: iScales, height: iRuler, age: iCake, sex: iSex,
  times: iSun, work: iBriefcase, gym: iClock, workday: iChair, steps: iFeet,
  days: iBarbell, place: iPin, weighIn: iWeigh,
}

/** The round button with his first initial, top right of Today and Journey */
export function YouButton({ name, onClick }: { name: string; onClick: () => void }) {
  const initial = name.trim().charAt(0).toUpperCase()
  return (
    <button type="button" className="you-btn" onClick={onClick} aria-label="You: your plan and setup">
      {initial || <Line raw={iUser} />}
    </button>
  )
}

/** One of his answers as a row */
export function AnswerRow({ a, id, onOpen }: { a: Answers; id: RowId; onOpen: (id: RowId) => void }) {
  const v = rowValue(a, id)
  return <NavRow icon={<Line raw={ICONS[id]} />} label={ROWS[id].label} value={v.text} hint={v.hint} onClick={() => onOpen(id)} />
}

/** A number that counts from the last one it showed to the new one, once the sheet over it has gone */
function useCountUp(value: number): number {
  const [shown, setShown] = useState(value)
  const was = useRef(value)
  useEffect(() => {
    const from = was.current
    was.current = value
    if (from === value) return
    let raf = 0
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const t0 = performance.now() + (still ? 0 : 250), ms = still ? 0 : 600
    const tick = (t: number) => {
      const p = ms ? Math.max(0, Math.min(1, (t - t0) / ms)) : 1
      setShown(from + (value - from) * (1 - Math.pow(1 - p, 3)))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value])
  return shown
}

/** A plan tile: flat card, the drawing, the number (counting up when it changes), and what it's per */
function PlanTile({ img, value, show, unit, label, onClick }: {
  img: string; value: number; show: (n: number) => string; unit: string; label: string; onClick: () => void
}) {
  const n = useCountUp(value)
  return (
    <button type="button" className="you-tile" onClick={onClick} aria-label={`${label}: ${show(value)} ${unit}. Why this number`}>
      <img src={img} alt="" />
      <b>{show(n)}</b>
      <span>{unit}</span>
    </button>
  )
}

/** A card of rows with a rule between them (the You page's groups, Journey's weight and tape rows) */
export function Card({ children }: { children: ReactNode }) {
  return <div className="you-card">{children}</div>
}

export function YouView({ a, name, drift, signingOut, onBack, onRow, onTile, onDrift, onFeedback, onSignOut, onStartOver, onDelete }: {
  a: Answers; name: string; signingOut: boolean
  drift: { title: string; line: string; kg: number } | null
  onBack: () => void; onRow: (id: RowId) => void; onTile: (t: Tile) => void; onDrift: (kg: number) => void
  onFeedback: () => void; onSignOut: () => void
  onStartOver: () => void; onDelete: () => void
}) {
  const p = planNumbers(a)
  const tiles: { t: Tile; img: string; value: number; show: (n: number) => string; unit: string; label: string }[] = [
    { t: 'cal', img: bowl, value: p.calories, show: n => Math.round(n).toLocaleString('en-IN'), unit: 'a day', label: 'Calories' },
    { t: 'workouts', img: dumbbell, value: p.workouts, show: n => String(Math.round(n)), unit: 'a week', label: 'Workouts' },
    { t: 'water', img: bottle, value: p.waterMl, show: n => `${fmtLitres(Math.round(n / 10) * 10)} L`, unit: 'a day', label: 'Water' },
  ]
  return (
    <div className="you">
      <div className="you__top"><BackButton onClick={onBack} /></div>
      <h1 className="you__name">{name.split(/\s+/)[0] || 'You'}</h1>

      {drift && (
        <section className="you-drift">
          <div>
            <p className="you-drift__title">{drift.title}</p>
            <p className="you-drift__line">{drift.line}</p>
          </div>
          <button type="button" className="you-drift__btn" onClick={() => onDrift(drift.kg)}>Update</button>
        </section>
      )}

      <h2 className="you__group">Your plan</h2>
      <div className="you-tiles">
        {tiles.map(x => <PlanTile key={x.t} img={x.img} value={x.value} show={x.show} unit={x.unit} label={x.label} onClick={() => onTile(x.t)} />)}
      </div>

      {GROUPS.map(g => {
        const rows = g.rows.filter(id => applies(a, id))
        if (!rows.length) return null
        return (
          <section key={g.title}>
            <h2 className="you__group">{g.title}</h2>
            <Card>{rows.map(id => <AnswerRow key={id} a={a} id={id} onOpen={onRow} />)}</Card>
          </section>
        )
      })}

      <div className="you__end">
        <Card>
          <NavRow icon={<Line raw={iChat} />} label="Share feedback" onClick={onFeedback} />
          <NavRow icon={<Line raw={iSignOut} />} label={signingOut ? 'Signing out…' : 'Sign out'} disabled={signingOut} onClick={onSignOut} />
        </Card>
      </div>
      <section>
        <h2 className="you__group">Account</h2>
        <Card>
          <NavRow icon={<Line raw={iStartOver} />} label="Start over" onClick={onStartOver} />
          <NavRow icon={<Line raw={iBin} />} label="Delete account" onClick={onDelete} />
        </Card>
      </section>
      <p className="you__version">digin {VERSION}</p>
    </div>
  )
}
