/* You: his plan's three numbers, his setup answers as rows, feedback and sign out. Opens from the round button on Today and Journey. */
import type { ReactNode } from 'react'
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
import { NavRow } from './kit'
import { applies, GROUPS, planNumbers, ROWS, rowValue, VERSION, type RowId, type Tile } from './you'

const inner = (raw: string) => raw.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
/** A plain line icon in the text colour of where it sits (grey on the rows) */
function Line({ raw }: { raw: string }) {
  return <svg className="you-icon" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" dangerouslySetInnerHTML={{ __html: inner(raw) }} />
}

const ICONS: Record<RowId, string> = {
  goal: iTarget, target: iFlag, date: iCalendar,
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

function Card({ children }: { children: ReactNode }) {
  return <div className="you-card">{children}</div>
}

export function YouView({ a, name, drift, onBack, onRow, onTile, onDrift, onFeedback, onSignOut }: {
  a: Answers; name: string
  drift: { title: string; line: string; kg: number } | null
  onBack: () => void; onRow: (id: RowId) => void; onTile: (t: Tile) => void; onDrift: (kg: number) => void
  onFeedback: () => void; onSignOut: () => void
}) {
  const p = planNumbers(a)
  const tiles: { t: Tile; img: string; num: string; unit: string; label: string }[] = [
    { t: 'cal', img: bowl, num: p.calories.toLocaleString('en-IN'), unit: 'a day', label: 'Calories' },
    { t: 'workouts', img: dumbbell, num: String(p.workouts), unit: 'a week', label: 'Workouts' },
    { t: 'water', img: bottle, num: `${fmtLitres(p.waterMl)} L`, unit: 'a day', label: 'Water' },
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
        {tiles.map(x => (
          <button key={x.t} type="button" className="you-tile" onClick={() => onTile(x.t)} aria-label={`${x.label}: ${x.num} ${x.unit}. Why this number`}>
            <img src={x.img} alt="" />
            <b>{x.num}</b>
            <span>{x.unit}</span>
          </button>
        ))}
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
          <NavRow icon={<Line raw={iSignOut} />} label="Sign out" onClick={onSignOut} />
        </Card>
      </div>
      <p className="you__version">digin {VERSION}</p>
    </div>
  )
}
