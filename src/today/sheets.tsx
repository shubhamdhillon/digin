import { useState } from 'react'
/* Every sheet Today and Journey open. Copy follows the Today spec. */
import { Sheet, SheetHead } from './Sheet'
import { Chips, MainButton, NeedsLine, NumberStep, QuietLine, QuietLink, SecondButton } from './kit'
import { Art, WaterDrop } from './Art'
import { DaySquare } from './Week'
import { catOf } from './food'
import { extraLine, extraShort } from './extras'
import { eatenLine, mealTotal, needsLine, readMeal } from './meal'
import { fmtTime, MEAL_COLOR, shortName } from './plan'
import { addDays } from './log'
import {
  coachNote, dayLine, dayName, dayTitle, evalDay, evalWeek, firstNeeds, fmtDate, lostOf, lower, projectToday, relDay, wayBack,
  type Ctx, type DayEval, type NeedsSpot,
} from './score'
import { ICON } from './palette'
import { SIZES, sizeLabel, waterText } from './water'
import { clampKg, fmtKg, MAX_KG, MIN_KG, readKg } from './weight'
import { useVisibleArea } from '../lib/viewport'
import type { Container } from '../onboarding/answers'

/* ---------- Day sheet ---------- */

function rowsFor(ctx: Ctx, e: DayEval) {
  const rows: { icon: React.ReactNode; name: string; value: string; tone?: 'warm' | 'dim' | 'lav' }[] = []
  const open = e.state === 'open'
  const future = e.state === 'future'
  for (const m of e.plan.meals) {
    const l = e.log.meals[m.id]
    const icon = <Art name={l?.status === 'swap' && l.cat ? catOf(l.cat).icon : m.icon} color={l?.status === 'swap' && l.cat ? catOf(l.cat).color : MEAL_COLOR[m.icon]} size={22} muted={l?.status === 'skip'} />
    if (future) rows.push({ icon, name: shortName(m.name), value: fmtTime(m.time), tone: 'dim' })
    else if (l?.status === 'done' || l?.status === 'swap') {
      const s = eatenLine(mealTotal(readMeal(m, l)))
      rows.push({ icon, name: shortName(m.name), value: s.text, tone: s.tone === 'needs' ? 'warm' : undefined })
    }
    else if (l?.status === 'skip') rows.push({ icon, name: shortName(m.name), value: 'Skipped', tone: 'dim' })
    else if (open) rows.push({ icon, name: shortName(m.name), value: ctx.now > m.time + 90 ? `Was at ${fmtTime(m.time)}` : fmtTime(m.time), tone: 'dim' })
    else rows.push({ icon, name: shortName(m.name), value: 'Not logged', tone: 'dim' })
  }
  const w = e.log.workout
  if (e.plan.workout) {
    const icon = <Art name="barbell" color={ICON.workout} size={22} muted={w?.status === 'skip' || w?.status === 'excused'} />
    const value = future ? fmtTime(e.plan.workout.time)
      : w?.status === 'done' ? 'Done'
      : w?.status === 'excused' ? 'Not feeling well'
      : e.madeUpLater ? 'Made up later'
      : w?.status === 'skip' || !open ? 'Skipped'
      : fmtTime(e.plan.workout.time)
    rows.push({ icon, name: e.plan.workout.name, value, tone: value === 'Skipped' ? 'warm' : value === 'Done' || value === 'Made up later' ? undefined : 'dim' })
  } else if (w?.status === 'done') {
    rows.push({ icon: <Art name="barbell" color={ICON.workout} size={22} />, name: w.makeupFor ? `Make-up for ${dayName(w.makeupFor)}` : 'Extra session', value: 'Done' })
  } else {
    rows.push({ icon: <Art name="zzz" color={ICON.rest} size={22} />, name: 'Rest day', value: 'No gym' , tone: 'dim' })
  }
  e.log.extras.forEach((x, i) => {
    const c = catOf(x.cat)
    const line = extraLine(x)
    rows.push({ icon: <Art name={c.icon} color={c.color} size={22} />, name: extraShort(x, i), value: line.text, tone: line.tone === 'needs' ? 'warm' : line.tone === 'busy' ? 'dim' : undefined })
  })
  for (const wk of e.log.walks) rows.push({ icon: <Art name="sneaker-move" color={ICON.walk} size={22} />, name: 'Walk', value: `${wk.min} min` })
  return rows
}

export function DaySheet({ ctx, dayKey, onClose, onWalk, onFill, onNeeds }: {
  ctx: Ctx; dayKey: string; onClose: () => void; onWalk: () => void; onFill: () => void
  /** Opens the food that needs calories */
  onNeeds: (spot: NeedsSpot) => void
}) {
  const e = evalDay(ctx, dayKey)
  const needsAt = e.needs > 0 ? firstNeeds(e) : null
  const recent = dayKey === ctx.today || dayKey === addDays(ctx.today, -1)
  const lostNow = e.state === 'open' ? lostOf(projectToday(ctx).cost) : e.lost
  const back = recent && e.state !== 'none' && e.state !== 'future' ? wayBack(ctx, lostNow) : null
  const note = e.state === 'future' ? null : coachNote(ctx, e)
  const date = dayKey === ctx.today ? 'Today' : dayKey === addDays(ctx.today, -1) ? `Yesterday, ${fmtDate(dayKey)}` : `${dayName(dayKey)}, ${fmtDate(dayKey)}`
  return (
    <Sheet onClose={onClose} label={dayTitle(e)}>
      <div className="ds-top">
        <DaySquare e={e} size="lg" today={dayKey === ctx.today} />
        <div>
          <p className="ds-top__date">{date}</p>
          <h2 className="ds-top__title">{dayTitle(e)}</h2>
        </div>
      </div>
      <p className="ds-line">{dayLine(ctx, e)}</p>
      {needsAt && <NeedsLine text={needsLine(e.needs)} onClick={() => onNeeds(needsAt)} />}
      {e.state !== 'none' && (
        <div className="ds-rows">
          {rowsFor(ctx, e).map((r, i) => (
            <div className="ds-row" key={i}>{r.icon}<b>{r.name}</b><span className={r.tone ? `is-${r.tone}` : ''}>{r.value}</span></div>
          ))}
        </div>
      )}
      {back && (
        <p className="ds-back">
          {back.kind === 'walk'
            ? `A ${back.min} min walk ${back.slot} covers it.`
            : back.kind === 'two'
              ? `A ${back.min} min walk today and another tomorrow covers it.`
              : `Walk ${back.min} min a day this week to win back a day.`}
        </p>
      )}
      {note && <p className="ds-note">{note}</p>}
      {e.state === 'none' && dayKey === addDays(ctx.today, -1) && (
        <>
          <p className="ds-back">Remember what you ate?</p>
          <MainButton onClick={onFill}>Fill it in</MainButton>
        </>
      )}
      {back && <MainButton onClick={onWalk}>Log a walk</MainButton>}
    </Sheet>
  )
}

/* ---------- Week sheet ---------- */

export function WeekSheet({ ctx, monday, onClose, onDay }: { ctx: Ctx; monday: string; onClose: () => void; onDay: (key: string) => void }) {
  const w = evalWeek(ctx, monday)
  const short = (e: DayEval) =>
    e.state === 'future' ? (e.rest ? 'Rest day' : e.plan.workout?.name ?? '')
    : e.state === 'open' ? 'Today'
    : e.state === 'before' ? 'Before you started'
    : e.state === 'none' ? 'Nothing logged'
    : dayTitle(e)
  const sunday = addDays(monday, 6)
  const lostRounded = Math.round(w.lost)
  const left = Math.max(0, w.target - w.good)
  const muscleNote = w.workoutsPlanned > 0 && (w.closed
    ? w.workoutsDone < Math.min(ctx.coach.workoutsMin, w.workoutsPlanned)
    : w.workoutsDone + w.days.filter(d => d.key >= ctx.today && !d.rest).length < Math.min(ctx.coach.workoutsMin, w.workoutsPlanned))
  return (
    <Sheet onClose={onClose} label={`Week ${w.index}`} tall>
      <div className="ws-head">
        <p className="ds-top__date">{fmtDate(monday)} to {fmtDate(sunday)}</p>
        <h2 className="ds-top__title">Week {w.index}</h2>
        <p className="ds-line">{w.good} good {w.good === 1 ? 'day' : 'days'}, {w.workoutsDone} of {w.workoutsPlanned} workouts</p>
      </div>
      <div className="ds-rows">
        {w.days.map(e => {
          const can = e.state !== 'future' && e.state !== 'before'
          return (
            <button className="ws-row" key={e.key} disabled={!can} onClick={() => can && onDay(e.key)}>
              <DaySquare e={e} size="sm" today={e.key === ctx.today} />
              <b>{dayName(e.key)}</b>
              <span className={e.state === 'off' ? 'is-warm' : e.state === 'open' ? 'is-lav' : e.state === 'future' || e.state === 'before' || e.state === 'none' ? 'is-dim' : ''}>{short(e)}</span>
            </button>
          )
        })}
      </div>
      <p className="ds-back">
        {w.closed
          ? (lostRounded <= 0 ? 'Nothing lost this week.' : `This week cost about ${lostRounded} ${lostRounded === 1 ? 'day' : 'days'}.`)
          : left > 0 ? `${left} more good ${left === 1 ? 'day' : 'days'} keeps this week.` : 'This week is kept. The rest is a bonus.'}
      </p>
      {muscleNote && <p className="ds-note">Fewer workouts means more of what you lose is muscle.</p>}
    </Sheet>
  )
}

/* ---------- Workout options (hold) ---------- */

export function WorkoutSheet({ ctx, dayKey, onClose, onDone, onSkip, onExcuse, onUndo }: {
  ctx: Ctx; dayKey: string; onClose: () => void; onDone: () => void; onSkip: () => void; onExcuse: () => void; onUndo: () => void
}) {
  const e = evalDay(ctx, dayKey)
  const w = e.log.workout
  const name = e.plan.workout?.name ?? 'Workout'
  if (w?.status === 'done' || w?.status === 'skip' || w?.status === 'excused') {
    return (
      <Sheet onClose={onClose} label={name}>
        <SheetHead icon={<Art name="barbell" color={ICON.workout} size={40} />} title={name}
          line={w.status === 'done' ? 'Marked as done.' : w.status === 'skip' ? 'Marked as skipped.' : 'Marked as not feeling well.'} />
        <MainButton onClick={onUndo}>{w.status === 'done' ? 'Not done yet' : 'Undo that'}</MainButton>
        <QuietLink onClick={onClose}>Cancel</QuietLink>
      </Sheet>
    )
  }
  return (
    <Sheet onClose={onClose} label={name}>
      <SheetHead icon={<Art name="barbell" color={ICON.workout} size={40} />} title={name}
        line={e.plan.workout ? `Planned for ${fmtTime(e.plan.workout.time)}` : 'An extra session'} />
      {e.plan.workout?.moves && (
        <div className="ds-rows ws-moves">
          {e.plan.workout.moves.map((m, i) => {
            const [what, how] = m.split(/,\s*(?=\d)/)
            return <div key={i} className="ds-row"><b>{what}</b>{how && <span>{how}</span>}</div>
          })}
        </div>
      )}
      <MainButton onClick={onDone}>I trained</MainButton>
      <SecondButton onClick={onSkip}>Skip it today</SecondButton>
      <QuietLink onClick={onExcuse}>I'm not feeling well</QuietLink>
    </Sheet>
  )
}

/* ---------- Rest day: train anyway? ---------- */

export function RestSheet({ owed, onClose, onYes }: { owed: { key: string; name: string } | null; onClose: () => void; onYes: () => void }) {
  return (
    <Sheet onClose={onClose} label={owed ? 'Up for a workout?' : 'Feel like training?'}>
      <SheetHead
        icon={<Art name="zzz" color={ICON.rest} size={40} />}
        title={owed ? 'Up for a workout?' : 'Feel like training?'}
        line={owed ? `You skipped ${owed.name} on ${dayName(owed.key)}. Today works for it too.` : 'It\'s a rest day. An extra session still counts.'}
      />
      <MainButton onClick={onYes}>Yes, train today</MainButton>
      <SecondButton onClick={onClose}>No, I'll rest</SecondButton>
    </Sheet>
  )
}

/* ---------- Water (hold) ---------- */

/** Hold on the water tile: a size chip adds that size once and makes it what a tap adds. Or take away the last. */
export function WaterSheet({ ml, goal, usual, onClose, onAdd, onRemove }: {
  ml: number; goal: number; usual: Container; onClose: () => void
  onAdd: (c: Container) => void; onRemove: () => void
}) {
  return (
    <Sheet onClose={onClose} label="Water">
      <SheetHead icon={<WaterDrop level={ml / goal} size={40} />} title="Water" line={`${waterText(ml, goal)} so far.`} />
      <Chips wrap label="Add" items={SIZES.map(s => s.label)} marked={sizeLabel(usual)} onPick={label => onAdd(SIZES.find(s => s.label === label)!.c)} />
      {ml > 0 && <QuietLink onClick={onRemove}>Remove last</QuietLink>}
    </Sheet>
  )
}

/* ---------- Weight ---------- */

/** One weight for a day. start: the number it opens on. last: the latest weight before this week. No verdict on one reading. */
export function WeightSheet({ title, line, start, last, onClose, onSave }: {
  title: string; line?: string; start: number
  last: { kg: number; lastWeek: boolean } | null
  onClose: () => void; onSave: (kg: number) => void
}) {
  const [kg, setKg] = useState<number | null>(clampKg(start))
  const [shown, setShown] = useState(clampKg(start))
  const [typing, setTyping] = useState(false)
  const area = useVisibleArea(typing)
  return (
    <Sheet onClose={onClose} label={title} area={area}>
      <SheetHead title={title} line={line} />
      <NumberStep value={shown} step={0.1} min={MIN_KG} max={MAX_KG} unit="kg" label="Your weight"
        read={readKg} show={fmtKg} typing={setTyping}
        onChange={n => { setKg(n); if (n !== null) setShown(n) }} />
      {last && <QuietLine>{last.lastWeek ? 'Last week' : 'Last time'} {fmtKg(last.kg)} kg</QuietLine>}
      <MainButton onClick={() => { if (kg !== null) onSave(kg) }} disabled={kg === null}>Save</MainButton>
    </Sheet>
  )
}

/* ---------- Walk ---------- */

const WALKS = [10, 15, 20, 30]

export function WalkSheet({ ctx, dayKey, onClose, onLog }: { ctx: Ctx; dayKey: string; onClose: () => void; onLog: (min: number) => void }) {
  return (
    <Sheet onClose={onClose} label="How long did you walk?">
      <SheetHead icon={<Art name="sneaker-move" color={ICON.walk} size={40} />} title="How long did you walk?" line={`${relDay(ctx, dayKey)}, at a brisk pace.`} />
      <Chips wrap label="How long" items={WALKS.map(m => `${m} min`)} onPick={s => onLog(parseInt(s, 10))} />
    </Sheet>
  )
}

/* ---------- Plus ---------- */

export function PlusSheet({ onClose, onExtra, onAsk }: { onClose: () => void; onExtra: () => void; onAsk: () => void }) {
  return (
    <Sheet onClose={onClose} label="Add">
      <div className="plus-rows">
        <button className="plus-row" onClick={onAsk}>
          <Art name="pizza" color={ICON.ask} size={30} />
          <span><b>Can I eat this?</b><em>See what it costs before you eat.</em></span>
        </button>
        <button className="plus-row" onClick={onExtra}>
          <Art name="cookie" color={ICON.extra} size={30} />
          <span><b>Something extra</b><em>Food on top of your meals.</em></span>
        </button>
      </div>
    </Sheet>
  )
}

/* ---------- The night question ---------- */

export function NightSheet({ ctx, dayKey, mealId, onClose, onAte, onDifferent, onSkip, onLater, onTrained, onSkipWorkout, onUnwell }: {
  ctx: Ctx; dayKey: string; mealId?: string; onClose: () => void; onAte: () => void; onDifferent: () => void; onSkip: () => void; onLater: () => void
  onTrained: () => void; onSkipWorkout: () => void; onUnwell: () => void
}) {
  const e = evalDay(ctx, dayKey)
  const last = dayKey !== ctx.today
  if (!mealId) {
    const name = e.plan.workout?.name ?? 'Workout'
    return (
      <Sheet onClose={onClose} label="Did you train?">
        <SheetHead icon={<Art name="barbell" color={ICON.workout} size={40} />} title={last ? 'Did you train yesterday?' : 'Did you train today?'} line={`${name} was planned.`} />
        <MainButton onClick={onTrained}>Yes, I did</MainButton>
        <SecondButton onClick={onSkipWorkout}>I skipped it</SecondButton>
        <QuietLink onClick={onUnwell}>I wasn't feeling well</QuietLink>
        <QuietLink onClick={onLater}>Not now</QuietLink>
      </Sheet>
    )
  }
  const m = e.plan.meals.find(x => x.id === mealId)
  if (!m) return null
  const left = e.plan.meals.filter(x => !e.log.meals[x.id]).length
  return (
    <Sheet onClose={onClose} label={`Did you have ${lower(m.name)}?`}>
      <SheetHead icon={<Art name={m.icon} color={MEAL_COLOR[m.icon]} size={40} />}
        title={last ? `Did you have ${lower(m.name)} last night?` : `Did you have ${lower(m.name)}?`}
        line={last ? 'Yesterday closes once you answer.' : left <= 1 ? 'It\'s the last thing left today.' : `Planned for ${fmtTime(m.time)}.`} />
      <MainButton onClick={onAte}>Yes, as planned</MainButton>
      <SecondButton onClick={onDifferent}>It was different</SecondButton>
      <QuietLink onClick={onSkip}>I skipped it</QuietLink>
      <QuietLink onClick={onLater}>Not now</QuietLink>
    </Sheet>
  )
}
