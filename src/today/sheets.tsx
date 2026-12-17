/* Every sheet Today and Journey open. Copy follows the Today spec. */
import { Sheet, SheetButton, SheetHead } from './Sheet'
import { Art, WaterDrop } from './Art'
import { DaySquare } from './Week'
import { catOf } from './food'
import { extraLine, extraShort } from './extras'
import { eatenLine, mealTotal, readMeal } from './meal'
import { fmtTime, MEAL_COLOR, shortName } from './plan'
import { addDays } from './log'
import {
  coachNote, dayLine, dayName, dayTitle, evalDay, evalWeek, fmtDate, lower, projectToday, relDay, wayBack,
  type Ctx, type DayEval,
} from './score'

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
    const icon = <Art name="barbell" color="#F2552C" size={22} muted={w?.status === 'skip' || w?.status === 'excused'} />
    const value = future ? fmtTime(e.plan.workout.time)
      : w?.status === 'done' ? 'Done'
      : w?.status === 'excused' ? 'Not feeling well'
      : e.madeUpLater ? 'Made up later'
      : w?.status === 'skip' || !open ? 'Skipped'
      : fmtTime(e.plan.workout.time)
    rows.push({ icon, name: e.plan.workout.name, value, tone: value === 'Skipped' ? 'warm' : value === 'Done' || value === 'Made up later' ? undefined : 'dim' })
  } else if (w?.status === 'done') {
    rows.push({ icon: <Art name="barbell" color="#F2552C" size={22} />, name: w.makeupFor ? `Make-up for ${dayName(w.makeupFor)}` : 'Extra session', value: 'Done' })
  } else {
    rows.push({ icon: <Art name="zzz" color="#9C88FF" size={22} />, name: 'Rest day', value: 'No gym' , tone: 'dim' })
  }
  e.log.extras.forEach((x, i) => {
    const c = catOf(x.cat)
    const line = extraLine(x)
    rows.push({ icon: <Art name={c.icon} color={c.color} size={22} />, name: extraShort(x, i), value: line.text, tone: line.tone === 'needs' ? 'warm' : line.tone === 'busy' ? 'dim' : undefined })
  })
  for (const wk of e.log.walks) rows.push({ icon: <Art name="sneaker-move" color="#1AB18E" size={22} />, name: 'Walk', value: `${wk.min} min` })
  return rows
}

export function DaySheet({ ctx, dayKey, onClose, onWalk, onFill }: { ctx: Ctx; dayKey: string; onClose: () => void; onWalk: () => void; onFill: () => void }) {
  const e = evalDay(ctx, dayKey)
  const recent = dayKey === ctx.today || dayKey === addDays(ctx.today, -1)
  const lostNow = e.state === 'open' ? Math.max(0, 1 - projectToday(ctx)) : e.lost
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
          <SheetButton kind="main" onClick={onFill}>Fill it in</SheetButton>
        </>
      )}
      {back && <SheetButton kind="main" onClick={onWalk}>Log a walk</SheetButton>}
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
        <SheetHead icon={<Art name="barbell" color="#F2552C" size={40} />} title={name}
          line={w.status === 'done' ? 'Marked as done.' : w.status === 'skip' ? 'Marked as skipped.' : 'Marked as not feeling well.'} />
        <SheetButton kind="main" onClick={onUndo}>{w.status === 'done' ? 'Not done yet' : 'Undo that'}</SheetButton>
        <SheetButton kind="quiet" onClick={onClose}>Cancel</SheetButton>
      </Sheet>
    )
  }
  return (
    <Sheet onClose={onClose} label={name}>
      <SheetHead icon={<Art name="barbell" color="#F2552C" size={40} />} title={name}
        line={e.plan.workout ? `Planned for ${fmtTime(e.plan.workout.time)}` : 'An extra session'} />
      {e.plan.workout?.moves && (
        <div className="ds-rows ws-moves">
          {e.plan.workout.moves.map((m, i) => {
            const [what, how] = m.split(/,\s*(?=\d)/)
            return <div key={i} className="ds-row"><b>{what}</b>{how && <span>{how}</span>}</div>
          })}
        </div>
      )}
      <SheetButton kind="main" onClick={onDone}>I trained</SheetButton>
      <SheetButton onClick={onSkip}>Skip it today</SheetButton>
      <SheetButton kind="quiet" onClick={onExcuse}>I'm not feeling well</SheetButton>
    </Sheet>
  )
}

/* ---------- Rest day: train anyway? ---------- */

export function RestSheet({ owed, onClose, onYes }: { owed: { key: string; name: string } | null; onClose: () => void; onYes: () => void }) {
  return (
    <Sheet onClose={onClose} label={owed ? 'Up for a workout?' : 'Feel like training?'}>
      <SheetHead
        icon={<Art name="zzz" color="#9C88FF" size={40} />}
        title={owed ? 'Up for a workout?' : 'Feel like training?'}
        line={owed ? `You skipped ${owed.name} on ${dayName(owed.key)}. Today works for it too.` : 'It\'s a rest day. An extra session still counts.'}
      />
      <SheetButton kind="main" onClick={onYes}>Yes, train today</SheetButton>
      <SheetButton onClick={onClose}>No, I'll rest</SheetButton>
    </Sheet>
  )
}

/* ---------- Water (hold) ---------- */

export function WaterSheet({ n, goal, word, onClose, onRemove }: { n: number; goal: number; word: [string, string]; onClose: () => void; onRemove: () => void }) {
  return (
    <Sheet onClose={onClose} label="Water">
      <SheetHead icon={<WaterDrop level={n / goal} size={40} />} title="Water" line={`${n} of ${goal} ${goal === 1 ? word[0] : word[1]} so far.`} />
      {n > 0 && <SheetButton kind="main" onClick={onRemove}>Remove one {word[0]}</SheetButton>}
      <SheetButton kind="quiet" onClick={onClose}>Cancel</SheetButton>
    </Sheet>
  )
}

/* ---------- Walk ---------- */

export function WalkSheet({ ctx, dayKey, onClose, onLog }: { ctx: Ctx; dayKey: string; onClose: () => void; onLog: (min: number) => void }) {
  return (
    <Sheet onClose={onClose} label="How long did you walk?">
      <SheetHead icon={<Art name="sneaker-move" color="#1AB18E" size={40} />} title="How long did you walk?" line={`${relDay(ctx, dayKey)}, at a brisk pace.`} />
      <div className="choice-grid">
        {[10, 15, 20, 30].map(m => <button key={m} className="choice" onClick={() => onLog(m)}>{m} min</button>)}
      </div>
    </Sheet>
  )
}

/* ---------- Plus ---------- */

export function PlusSheet({ onClose, onExtra, onAsk }: { onClose: () => void; onExtra: () => void; onAsk: () => void }) {
  return (
    <Sheet onClose={onClose} label="Add">
      <div className="plus-rows">
        <button className="plus-row" onClick={onAsk}>
          <Art name="pizza" color="#F2643A" size={30} />
          <span><b>Can I eat this?</b><em>See what it costs before you eat.</em></span>
        </button>
        <button className="plus-row" onClick={onExtra}>
          <Art name="cookie" color="#C98A4E" size={30} />
          <span><b>Something extra</b><em>Food on top of your meals.</em></span>
        </button>
      </div>
    </Sheet>
  )
}

/* ---------- The night question ---------- */

export function NightSheet({ ctx, dayKey, mealId, onClose, onAte, onElse, onSkip, onLater, onTrained, onSkipWorkout, onUnwell }: {
  ctx: Ctx; dayKey: string; mealId?: string; onClose: () => void; onAte: () => void; onElse: () => void; onSkip: () => void; onLater: () => void
  onTrained: () => void; onSkipWorkout: () => void; onUnwell: () => void
}) {
  const e = evalDay(ctx, dayKey)
  const last = dayKey !== ctx.today
  if (!mealId) {
    const name = e.plan.workout?.name ?? 'Workout'
    return (
      <Sheet onClose={onClose} label="Did you train?">
        <SheetHead icon={<Art name="barbell" color="#F2552C" size={40} />} title={last ? 'Did you train yesterday?' : 'Did you train today?'} line={`${name} was planned.`} />
        <SheetButton kind="main" onClick={onTrained}>Yes, I did</SheetButton>
        <SheetButton onClick={onSkipWorkout}>I skipped it</SheetButton>
        <SheetButton onClick={onUnwell}>I wasn't feeling well</SheetButton>
        <SheetButton kind="quiet" onClick={onLater}>Not now</SheetButton>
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
      <SheetButton kind="main" onClick={onAte}>Yes, as planned</SheetButton>
      <SheetButton onClick={onElse}>I had something else</SheetButton>
      <SheetButton onClick={onSkip}>I skipped it</SheetButton>
      <SheetButton kind="quiet" onClick={onLater}>Not now</SheetButton>
    </Sheet>
  )
}
