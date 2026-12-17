/* Journey: where you stand. The finish date first, then every week, newest on top. */
import { Flag } from './Art'
import { DaySquare } from './Week'
import { addDays, mondayOf } from './log'
import { evalJourney, evalWeek, fmtDate, weekIndex, weekWalk, type Ctx } from './score'
import { ICON } from './palette'

export function JourneyView({ ctx, onWeek }: { ctx: Ctx; onWeek: (monday: string) => void }) {
  const jr = evalJourney(ctx)
  const thisMonday = mondayOf(ctx.today)
  const firstMonday = mondayOf(ctx.j.start)
  const weeks: string[] = []
  for (let m = thisMonday; m >= firstMonday; m = addDays(m, -7)) weeks.push(m)
  if (!weeks.length) weeks.push(firstMonday)
  const perDay = jr.late > 0 ? weekWalk(ctx) : 0
  const early = weekIndex(ctx, thisMonday) <= 2
  return (
    <div className="journey">
      <h1 className="journey__title">Journey</h1>
      <section className="jhero">
        <Flag size={52} color={ICON.accent} />
        <p className="jhero__label">Finish by</p>
        <p className="jhero__date">{fmtDate(jr.now)}</p>
        {jr.late > 0
          ? <p className="jhero__late">{jr.late} {jr.late === 1 ? 'day' : 'days'} later</p>
          : <p className="jhero__ontime">Right on time</p>}
        {jr.late > 0 && <p className="jhero__planned">Planned for {fmtDate(jr.planned)}</p>}
        {jr.late > 0 && perDay > 0 && <p className="jhero__way">Walk {perDay} min a day this week to win a day back.</p>}
        {jr.late === 0 && early && <p className="jhero__way">Give it 2 to 3 weeks. Bodies are slow to show it.</p>}
      </section>

      <div className="section-head">
        <h2>Your weeks</h2>
        <span>Week {weekIndex(ctx, thisMonday)} of {jr.weeksTotal}</span>
      </div>
      <div className="jweeks">
        {weeks.map(m => {
          const w = evalWeek(ctx, m)
          const now = m === thisMonday
          return (
            <button key={m} className={`jweek ${now ? 'is-now' : ''}`} onClick={() => onWeek(m)} aria-label={`Week ${w.index}, ${now ? 'this week' : `${w.good} good days`}`}>
              <span className="jweek__n">Week {w.index}</span>
              <span className="jweek__sq">{w.days.map(d => <DaySquare key={d.key} e={d} size="sm" today={d.key === ctx.today} />)}</span>
              <span className="jweek__r">{now ? 'Now' : `${w.good} good ${w.good === 1 ? 'day' : 'days'}`}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
