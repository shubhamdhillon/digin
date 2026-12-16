import { useState, type ReactNode } from 'react'
import Stepper from './inputs/Stepper'
import type { Answers } from '../onboarding/answers'
import type { PlanDetail, PlanWorkoutDay } from '../lib/readPlan'

/* Step 3 of 3 for a plan: what the app understood, always in the same four cards
   in the same order, whatever was uploaded or typed:
     Each day · Meals · Training · Rules
   A card with nothing in it says so and offers Add. Every card has its own Edit. */

type Set = (p: Partial<Answers>) => void
const DAYS: PlanWorkoutDay['day'][] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const LETTER = { mon: 'M', tue: 'T', wed: 'W', thu: 'T', fri: 'F', sat: 'S', sun: 'S' }
const NAME = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' }
const EMPTY: PlanDetail = { meals: [], rules: [], workout: [] }
const short = (name: string) => name.replace(/\s*\(.*\)$/, '')
const mid = (r?: [number, number]) => (r ? Math.round((r[0] + r[1]) / 2) : undefined)

function Card({ title, meta, action, children }: { title: string; meta?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="plan-card">
      <header className="plan-card__head">
        <h2>{title}{meta && <span>{meta}</span>}</h2>
        {action}
      </header>
      {children}
    </section>
  )
}
const Toggle = ({ on, flip, add }: { on: boolean; flip: () => void; add?: boolean }) =>
  <button type="button" className="plan-card__edit" onClick={flip}>{on ? 'Done' : add ? 'Add' : 'Edit'}</button>
const Nothing = () => <p className="plan-card__none">Nothing here yet</p>

export default function PlanResult({ a, set }: { a: Answers; set: Set }) {
  const plan = a.planDetail ?? EMPTY
  const [editing, setEditing] = useState<'day' | 'meals' | 'train' | 'rules' | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const flip = (k: NonNullable<typeof editing>) => () => setEditing(editing === k ? null : k)
  const save = (p: Partial<PlanDetail>) => set({ planDetail: { ...plan, ...p } })

  // Training: the plan's own week if it has one, otherwise seven empty days to tap
  const week = DAYS.map(d => plan.workout.find(w => w.day === d) ?? { day: d, rest: true })
  const gymDays = plan.workout.length ? week.filter(d => !d.rest).length : a.myWorkoutDays
  const tapDay = (day: PlanWorkoutDay['day']) => {
    const next = week.map(d => (d.day === day ? { ...d, rest: !d.rest } : d))
    set({ planDetail: { ...plan, workout: next }, myWorkoutDays: next.filter(d => !d.rest).length })
  }

  return (
    <div className="plan-cards">
      <Card title="Each day" action={<Toggle on={editing === 'day'} add={!a.myNumbersSet} flip={() => { if (editing === 'day') set({ myNumbersSet: true }); flip('day')() }} />}>
        {editing === 'day' ? (
          <div className="plan-card__steppers">
            <Stepper value={a.myCalories} onChange={v => set({ myCalories: v })} step={50} min={800} max={6000} unit="cal" />
            <Stepper value={a.myProtein} onChange={v => set({ myProtein: v })} step={5} min={20} max={400} unit="g protein" />
          </div>
        ) : a.myNumbersSet ? (
          <div className="plan-stats">
            <p><b>{a.myCalories.toLocaleString('en-IN')}</b><span>calories</span></p>
            <p><b>{a.myProtein} g</b><span>protein</span></p>
          </div>
        ) : <Nothing />}
      </Card>

      <Card title="Meals" meta={plan.meals.length ? String(plan.meals.length) : undefined}
        action={plan.meals.length ? <Toggle on={editing === 'meals'} flip={flip('meals')} /> : undefined}>
        {plan.meals.length ? (
          <ul className="plan-rows">
            {plan.meals.map((m, i) => (
              <li key={i}>
                <button type="button" className="meal-row" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                  <span className="meal-row__name">{short(m.name)}{(m.soft || m.estimated) && <i>rough</i>}</span>
                  {editing === 'meals'
                    ? <span className="meal-row__remove" role="button" aria-label={`Remove ${short(m.name)}`} onClick={e => { e.stopPropagation(); save({ meals: plan.meals.filter((_, j) => j !== i) }) }}>×</span>
                    : <span className="meal-row__num">{mid(m.calories) ? `${mid(m.calories)} cal` : ''}</span>}
                </button>
                {open === i && m.items.length > 0 && <p className="meal-row__items">{m.items.join(' · ')}</p>}
              </li>
            ))}
          </ul>
        ) : <Nothing />}
      </Card>

      <Card title="Training" meta={gymDays !== undefined ? `${gymDays} ${gymDays === 1 ? 'day' : 'days'}` : undefined}
        action={<Toggle on={editing === 'train'} add={gymDays === undefined} flip={() => { if (editing === 'train' && a.myWorkoutDays === undefined) set({ myWorkoutDays: 0 }); flip('train')() }} />}>
        {gymDays === undefined && editing !== 'train' ? <Nothing /> : (
          <div className="plan-week">
            {week.map(d => (
              <button key={d.day} type="button" className="plan-day" aria-pressed={!d.rest} disabled={editing !== 'train'} onClick={() => tapDay(d.day)}
                aria-label={`${d.day}${d.rest ? ', rest' : `, ${d.focus ?? 'training'}`}`}>{LETTER[d.day]}</button>
            ))}
          </div>
        )}
        {week.some(d => !d.rest && d.focus) && editing !== 'train' && (
          <ul className="plan-train">
            {week.filter(d => !d.rest && d.focus).map(d => (
              <li key={d.day}><b>{NAME[d.day]}</b>{d.focus}{d.exercises?.length ? <span>{d.exercises.length} {d.exercises.length === 1 ? "exercise" : "exercises"}</span> : null}</li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Rules" action={plan.rules.length ? <Toggle on={editing === 'rules'} flip={flip('rules')} /> : undefined}>
        {plan.rules.length ? (
          <ul className="plan-rules">
            {plan.rules.map((r, i) => (
              <li key={i}>{r}{editing === 'rules' && <button type="button" aria-label={`Remove rule: ${r}`} onClick={() => save({ rules: plan.rules.filter((_, j) => j !== i) })}>×</button>}</li>
            ))}
          </ul>
        ) : <Nothing />}
      </Card>
    </div>
  )
}
