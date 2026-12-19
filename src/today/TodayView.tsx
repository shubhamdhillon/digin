/* Today: the week card, the workout and water, and the day's meals. */
import { cardLine, cardTitle, openCheck } from './tape'
import { Art, WaterDrop } from './Art'
import { fmtLitres, sizeSpoken, waterOf, waterText } from './water'
import { weighCard } from './weight'
import { useHold } from './useHold'
import { WeekStrip } from './Week'
import { catOf } from './food'
import { extraLine, extraShort } from './extras'
import { fmtTime, MEAL_COLOR, shortName, type MealPlan } from './plan'
import { mondayOf, type Extra, type MealLog } from './log'
import { eatenDish, eatenLine, mealTotal, readMeal } from './meal'
import { YouButton } from './YouView'
import { dayName, evalDay, evalWeek, fmtShortDate, header, owedWorkout, type Ctx } from './score'
import { ICON } from './palette'

export interface TodayActions {
  mealTap: (id: string) => void
  mealHold: (id: string) => void
  workoutTap: () => void
  workoutHold: () => void
  waterTap: () => void
  waterHold: () => void
  dayTap: (key: string) => void
  exitFill: () => void
  openJourney: () => void
  extraOpen: (index: number) => void
  weighOpen: () => void
  tapeOpen: () => void
  youOpen: () => void
}


const LATE_AFTER = 90

export function TodayView({ ctx, viewKey, fill, justLit, act, me }: {
  ctx: Ctx; viewKey: string; fill: boolean; justLit: Set<string>; act: TodayActions; me: string
}) {
  const e = evalDay(ctx, viewKey)
  const isToday = viewKey === ctx.today
  const week = evalWeek(ctx, mondayOf(ctx.today))
  const h = header(ctx)
  const meals = e.plan.meals
  const log = e.log
  const answered = meals.filter(m => log.meals[m.id]).length
  const firstOpen = isToday && !fill ? meals.find(m => !log.meals[m.id]) : undefined
  const cols = meals.length >= 5 ? 3 : 2

  return (
    <div className="today">
      <div className="today__top">
        <p className="today__date">{fmtShortDate(ctx.today)}</p>
        <YouButton name={me} onClick={act.youOpen} />
      </div>

      {fill ? (
        <section className="fillcard">
          <div>
            <h1 className="fillcard__title">Filling in {dayName(viewKey)}</h1>
            <p className="fillcard__line">Tap a meal to fill it in. Hold to log it as planned.</p>
          </div>
          <button className="fillcard__done" onClick={act.exitFill}>Done</button>
        </section>
      ) : (
        <section className="weekcard" aria-label="This week" onClick={act.openJourney}>
          <div className="weekcard__top">
            <div>
              <h1 className="weekcard__big">{h.big}</h1>
              <p className="weekcard__small">{h.small}</p>
            </div>
            <button className="weekcard__tag" onClick={ev => { ev.stopPropagation(); act.openJourney() }} aria-label={`Week ${Math.max(1, week.index)}. Open Journey`}>
              Week {Math.max(1, week.index)}
              <svg width="7" height="12" viewBox="0 0 7 12" aria-hidden="true"><path d="M1.2 1.2 5.6 6l-4.4 4.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>
          <WeekStrip days={week.days} today={ctx.today} onDay={act.dayTap} />
        </section>
      )}

      <div className="pair">
        <WorkoutTile ctx={ctx} viewKey={viewKey} lit={justLit.has(`${viewKey}:workout`)} act={act} />
        <WaterTile ctx={ctx} viewKey={viewKey} lit={justLit.has(`${viewKey}:water`)} act={act} />
      </div>

      {/* The tape check's sheet asks for the weight first, so on a day both would show, only the tape card does */}
      {!fill && (openCheck(ctx.a, ctx.j, ctx.today) ? <TapeCard ctx={ctx} onOpen={act.tapeOpen} /> : <WeighCard ctx={ctx} onOpen={act.weighOpen} />)}

      <div className="section-head">
        <h2>Meals</h2>
        <span>{answered} of {meals.length} logged</span>
      </div>
      <div className={`meals meals--${cols}`}>
        {meals.map((m, i) => (
          <MealTile
            key={m.id} m={m} l={log.meals[m.id]}
            wide={cols === 2 && meals.length % 2 === 1 && i === meals.length - 1}
            first={firstOpen?.id === m.id}
            late={isToday && !fill && !log.meals[m.id] && ctx.now > m.time + LATE_AFTER}
            lit={justLit.has(`${viewKey}:${m.id}`)}
            onTap={() => act.mealTap(m.id)} onHold={() => act.mealHold(m.id)}
          />
        ))}
      </div>

      {log.extras.length > 0 && (
        <>
          <div className="section-head">
            <h2>Extras</h2>
            <span>Off plan</span>
          </div>
          <div className="meals meals--2">
            {log.extras.map((x, i) => (
              <ExtraTile key={x.id ?? `${x.at}-${i}`} x={x} i={i} wide={log.extras.length % 2 === 1 && i === log.extras.length - 1} onOpen={() => act.extraOpen(i)} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/** Food on top of the plan. Never lights up; tap or hold to open the Extras sheet. */
function ExtraTile({ x, i, wide, onOpen }: { x: Extra; i: number; wide: boolean; onOpen: () => void }) {
  const hold = useHold(onOpen, onOpen)
  const c = catOf(x.cat)
  const name = extraShort(x, i)
  const line = extraLine(x)
  return (
    <button className={`tile hold ${wide ? 'tile--wide' : ''}`} style={{ '--c': c.color } as React.CSSProperties}
      aria-label={`Extra, ${name}, at ${fmtTime(x.at % 1440)}`} {...hold}>
      <span className="tile__icon"><Art name={c.icon} color={c.color} muted={!!x.pending} /></span>
      <b className="tile__name tile__name--one">{name}</b>
      {line.tone === 'needs' ? <span className="tile__sub tile__sub--needs">{line.text}</span>
        : line.tone === 'busy' ? <span className="tile__sub tile__sub--busy">{line.text}</span>
        : <span className="tile__sub tile__sub--warm">{line.text} · <span className="nowrap">{fmtTime(x.at % 1440)}</span></span>}
    </button>
  )
}

function MealTile({ m, l, first, late, lit, wide, onTap, onHold }: {
  m: MealPlan; l?: MealLog; first: boolean; late: boolean; lit: boolean; wide: boolean; onTap: () => void; onHold: () => void
}) {
  const hold = useHold(onTap, onHold)
  const color = MEAL_COLOR[m.icon]
  const icon = <Art name={m.icon} color={color} muted={l?.status === 'skip'} />
  let sub = <span className="tile__sub">{fmtTime(m.time)}</span>
  let dish = first && !l ? m.dish : ''
  let state = ''
  let said = `at ${fmtTime(m.time)}`
  if (l && l.status !== 'skip') {
    // Eaten: lit, whatever state its number is in. The line under it is what he actually had.
    const v = readMeal(m, l)
    const s = eatenLine(mealTotal(v))
    state = 'is-on'
    dish = eatenDish(v)
    sub = <span className={`tile__sub ${s.tone ? `tile__sub--${s.tone}` : ''}`}>{s.text}</span>
    said = `eaten, ${s.text}`
  } else if (l?.status === 'skip') {
    sub = <span className="tile__sub">Skipped</span>
    state = 'is-muted'
    said = 'skipped'
  } else if (late) {
    sub = <span className="tile__sub tile__sub--lav">Was at {fmtTime(m.time)}</span>
  } else if (first) {
    sub = <span className="tile__sub tile__sub--lav">Next · {fmtTime(m.time)}</span>
  }
  const label = `${shortName(m.name)}, ${said}`
  return (
    <button className={`tile hold ${state} ${lit ? 'just-lit' : ''} ${wide ? 'tile--wide' : ''}`} style={{ '--c': color } as React.CSSProperties}
      aria-label={label} aria-pressed={!!l && l.status !== 'skip'} {...hold}>
      <span className="tile__icon">{icon}</span>
      <b className="tile__name">{shortName(m.name)}</b>
      {dish && <span className="tile__dish">{dish}</span>}
      {sub}
    </button>
  )
}

function WorkoutTile({ ctx, viewKey, lit, act }: { ctx: Ctx; viewKey: string; lit: boolean; act: TodayActions }) {
  const hold = useHold(act.workoutTap, act.workoutHold)
  const e = evalDay(ctx, viewKey)
  const w = e.log.workout
  const coral = ICON.workout, lav = ICON.rest
  let icon = <Art name="barbell" color={coral} />
  let name = e.plan.workout?.name ?? 'Rest day'
  let sub = e.plan.workout ? fmtTime(e.plan.workout.time) : 'No gym today'
  let state = ''
  let color = coral
  if (e.plan.workout) {
    if (w?.status === 'done') { state = 'is-on'; sub = w.at ? `Done at ${fmtTime(w.at % 1440)}` : 'Done' }
    else if (w?.status === 'skip') { state = 'is-muted'; sub = 'Skipped'; icon = <Art name="barbell" color={coral} muted /> }
    else if (w?.status === 'excused') { state = 'is-muted'; sub = 'Off · not feeling well'; icon = <Art name="barbell" color={coral} muted /> }
  } else if (w?.makeupFor) {
    const owedName = evalDay(ctx, w.makeupFor).plan.workout?.name ?? 'Workout'
    name = owedName
    sub = w.status === 'done' ? `Made up for ${dayName(w.makeupFor)}` : `Making up for ${dayName(w.makeupFor)}`
    state = w.status === 'done' ? 'is-on' : ''
  } else if (w?.status === 'done') {
    name = 'Extra session'; sub = w.at ? `Done at ${fmtTime(w.at % 1440)}` : 'Done'; state = 'is-on'
  } else {
    icon = <Art name="zzz" color={lav} />
    state = 'is-on is-rest'
    color = lav
    const owed = viewKey === ctx.today ? owedWorkout(ctx) : null
    if (owed) sub = `${owed.name} to make up`
  }
  return (
    <button className={`tile hold ${state} ${lit ? 'just-lit' : ''}`} style={{ '--c': color } as React.CSSProperties}
      aria-label={`${name}, ${sub}`} aria-pressed={w?.status === 'done'} {...hold}>
      <span className="tile__icon">{icon}</span>
      <b className="tile__name">{name}</b>
      <span className="tile__sub">{sub}</span>
    </button>
  )
}

/** On his weigh-in day until a weight is saved; missed, once more the next day */
function WeighCard({ ctx, onOpen }: { ctx: Ctx; onOpen: () => void }) {
  const due = weighCard(ctx.j, ctx.today, ctx.a.weighIn ?? 'mon')
  if (!due) return null
  return (
    <button type="button" className="weighcard" onClick={onOpen}>
      <span>
        <b className="weighcard__title">{due === 'due' ? 'Weigh-in morning' : 'Weigh in today'}</b>
        <span className="weighcard__line">Before breakfast, after the loo.</span>
      </span>
      <svg width="8" height="14" viewBox="0 0 7 12" aria-hidden="true"><path d="M1.2 1.2 5.6 6l-4.4 4.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
  )
}

/** The tape check's card, while a check is open: on Today, and above Journey's hero */
export function TapeCard({ ctx, onOpen }: { ctx: Ctx; onOpen: () => void }) {
  const c = openCheck(ctx.a, ctx.j, ctx.today)
  if (!c) return null
  return (
    <button type="button" className="weighcard" onClick={onOpen}>
      <span>
        <b className="weighcard__title">{cardTitle(c)}</b>
        <span className="weighcard__line">{cardLine(c.missing)}</span>
      </span>
      <svg width="8" height="14" viewBox="0 0 7 12" aria-hidden="true"><path d="M1.2 1.2 5.6 6l-4.4 4.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
  )
}

function WaterTile({ ctx, viewKey, lit, act }: { ctx: Ctx; viewKey: string; lit: boolean; act: TodayActions }) {
  const hold = useHold(act.waterTap, act.waterHold)
  const ml = waterOf(evalDay(ctx, viewKey).log, ctx.coach.waterUsual)
  const goal = ctx.coach.waterGoal
  const full = ml >= goal
  return (
    <button className={`tile hold ${full ? 'is-on' : ''} ${lit ? 'just-lit' : ''}`} style={{ '--c': ICON.water } as React.CSSProperties}
      aria-label={`Water, ${fmtLitres(ml)} of ${fmtLitres(goal)} litres. Tap to add ${sizeSpoken(ctx.a.container)}.`} {...hold}>
      <span className="tile__icon"><WaterDrop level={ml / goal} /></span>
      <b className="tile__name">Water</b>
      <span className="tile__sub">{waterText(ml, goal)}</span>
    </button>
  )
}

