/* Today: the week card, the workout and water, and the day's meals. */
import { Art, WaterDrop } from './Art'
import { useHold } from './useHold'
import { WeekStrip } from './Week'
import { catOf, foodName } from './food'
import { fmtTime, MEAL_COLOR, shortName, type MealPlan } from './plan'
import { mondayOf, type Extra, type MealLog } from './log'
import { dayName, evalDay, evalWeek, fmtShortDate, header, owedWorkout, type Ctx } from './score'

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
}


const LATE_AFTER = 90

export function TodayView({ ctx, viewKey, fill, justLit, act }: {
  ctx: Ctx; viewKey: string; fill: boolean; justLit: Set<string>; act: TodayActions
}) {
  const e = evalDay(ctx, viewKey)
  const isToday = viewKey === ctx.today
  const week = evalWeek(ctx, mondayOf(ctx.today))
  const h = header(ctx)
  const meals = e.plan.meals
  const log = e.log
  const done = meals.filter(m => log.meals[m.id]?.status === 'done').length
  const firstOpen = isToday && !fill ? meals.find(m => !log.meals[m.id]) : undefined
  const cols = meals.length >= 5 ? 3 : 2

  return (
    <div className="today">
      <p className="today__date">{fmtShortDate(ctx.today)}</p>

      {fill ? (
        <section className="fillcard">
          <div>
            <h1 className="fillcard__title">Filling in {dayName(viewKey)}</h1>
            <p className="fillcard__line">Tap what you had. Hold for more.</p>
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

      <div className="section-head">
        <h2>Meals</h2>
        <span>{done} of {meals.length} on plan</span>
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
              <ExtraTile key={`${x.at}-${i}`} x={x} wide={log.extras.length % 2 === 1 && i === log.extras.length - 1} onOpen={() => act.extraOpen(i)} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/** Short size words that fit a tile next to the time. */
const TILE_SIZE = ['A little', 'Normal', 'A lot'] as const

/** Food on top of the plan. Never lights up; tap or hold to remove it. */
function ExtraTile({ x, wide, onOpen }: { x: Extra; wide: boolean; onOpen: () => void }) {
  const hold = useHold(onOpen, onOpen)
  const c = catOf(x.cat)
  return (
    <button className={`tile hold ${wide ? 'tile--wide' : ''}`} style={{ '--c': c.color } as React.CSSProperties}
      aria-label={`Extra, ${foodName(x)}, at ${fmtTime(x.at % 1440)}`} {...hold}>
      <span className="tile__icon"><Art name={c.icon} color={c.color} muted={!!x.pending} /></span>
      <b className="tile__name tile__name--one">{foodName(x)}</b>
      {x.pending?.stuck ? <span className="tile__sub tile__sub--warm">{x.pending.failed ? "Couldn't work out calories" : 'Tap to fix'}</span>
        : x.pending ? <span className="tile__sub tile__sub--busy">Working it out</span>
        : (
          <span className="tile__sub tile__sub--warm">
            {x.name ? `${Math.round(x.kcal / 10) * 10} cal` : TILE_SIZE[x.size ?? 1]} · <span className="nowrap">{fmtTime(x.at % 1440)}</span>
          </span>
        )}
    </button>
  )
}

function MealTile({ m, l, first, late, lit, wide, onTap, onHold }: {
  m: MealPlan; l?: MealLog; first: boolean; late: boolean; lit: boolean; wide: boolean; onTap: () => void; onHold: () => void
}) {
  const hold = useHold(onTap, onHold)
  const color = MEAL_COLOR[m.icon]
  let icon = <Art name={m.icon} color={color} />
  let sub = <span className="tile__sub">{fmtTime(m.time)}</span>
  let state = ''
  if (l?.status === 'done') {
    state = 'is-on'
    sub = <span className="tile__sub">Eaten at {fmtTime(l.at % 1440)}</span>
  } else if (l?.status === 'swap' && l.cat) {
    const c = catOf(l.cat)
    icon = <Art name={c.icon} color={c.color} />
    sub = l.pending?.stuck ? <span className="tile__sub tile__sub--warm">{l.pending.failed ? "Couldn't work out calories" : 'Tap to fix'}</span>
      : l.pending ? <span className="tile__sub tile__sub--busy">Working it out</span>
      : <span className="tile__sub tile__sub--warm">Had {l.name ? l.name.toLowerCase() : c.short} instead</span>
  } else if (l?.status === 'skip') {
    icon = <Art name={m.icon} color={color} muted />
    sub = <span className="tile__sub">Skipped</span>
    state = 'is-muted'
  } else if (late) {
    sub = <span className="tile__sub tile__sub--lav">Was at {fmtTime(m.time)}</span>
  } else if (first) {
    sub = <span className="tile__sub tile__sub--lav">Next · {fmtTime(m.time)}</span>
  }
  const label = `${shortName(m.name)}, ${l?.status === 'done' ? 'eaten' : l?.status === 'swap' ? 'had something else' : l?.status === 'skip' ? 'skipped' : `at ${fmtTime(m.time)}`}`
  return (
    <button className={`tile hold ${state} ${lit ? 'just-lit' : ''} ${wide ? 'tile--wide' : ''}`} style={{ '--c': color } as React.CSSProperties}
      aria-label={label} aria-pressed={l?.status === 'done'} {...hold}>
      <span className="tile__icon">{icon}</span>
      <b className="tile__name">{shortName(m.name)}</b>
      {first && !l && m.dish && <span className="tile__dish">{m.dish}</span>}
      {sub}
    </button>
  )
}

function WorkoutTile({ ctx, viewKey, lit, act }: { ctx: Ctx; viewKey: string; lit: boolean; act: TodayActions }) {
  const hold = useHold(act.workoutTap, act.workoutHold)
  const e = evalDay(ctx, viewKey)
  const w = e.log.workout
  const coral = '#F2552C', lav = '#9C88FF'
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

function WaterTile({ ctx, viewKey, lit, act }: { ctx: Ctx; viewKey: string; lit: boolean; act: TodayActions }) {
  const hold = useHold(act.waterTap, act.waterHold)
  const n = evalDay(ctx, viewKey).log.water
  const goal = ctx.coach.bottles
  const [one, many] = ctx.coach.bottleWord
  const full = n >= goal
  return (
    <button className={`tile hold ${full ? 'is-on' : ''} ${lit ? 'just-lit' : ''}`} style={{ '--c': '#2297F8' } as React.CSSProperties}
      aria-label={`Water, ${n} of ${goal} ${goal === 1 ? one : many}. Tap to add one.`} {...hold}>
      <span className="tile__icon"><WaterDrop level={n / goal} /></span>
      <b className="tile__name">Water</b>
      <span className="tile__sub">{n} of {goal} {goal === 1 ? one : many}</span>
    </button>
  )
}

