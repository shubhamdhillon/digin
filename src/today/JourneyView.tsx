/* Journey: three questions, one card each (How it's going · Where it slips · How far), then every week, newest on top.
   The rules and the words are in journey.ts. */
import { DaySquare } from './Week'
import { addDays, mondayOf } from './log'
import { evalWeek, fmtDate, type Ctx } from './score'
import { NavRow } from './kit'
import { Card, Line, YouButton } from './YouView'
import { TapeCard } from './TodayView'
import { lastCheck } from './tape'
import { goingLabel, howFar, howItsGoing, newestWeight, noResult } from './journey'
import iRuler from '@phosphor-icons/core/assets/regular/ruler.svg?raw'
import iScales from '@phosphor-icons/core/assets/regular/scales.svg?raw'

export function JourneyView({ ctx, me, onYou, onWeek, onWeight, onTape, onTapeResult }: {
  ctx: Ctx; me: string; onYou: () => void; onWeek: (monday: string) => void; onWeight: () => void
  /** The open tape check's sheet; a past check's result */
  onTape: () => void; onTapeResult: (key: string) => void
}) {
  const last = lastCheck(ctx.j)
  const thisMonday = mondayOf(ctx.today)
  const firstMonday = mondayOf(ctx.j.start)
  const weeks: string[] = []
  for (let m = thisMonday; m >= firstMonday; m = addDays(m, -7)) weeks.push(m)
  if (!weeks.length) weeks.push(firstMonday)
  const going = howItsGoing(ctx)
  const far = howFar(ctx)
  return (
    <div className="journey">
      <div className="journey__top">
        <h1 className="journey__title">Journey</h1>
        <YouButton name={me} onClick={onYou} />
      </div>
      <TapeCard ctx={ctx} onOpen={onTape} />

      <section className="jcard" aria-label="How it's going">
        <p className="jcard__label">{goingLabel(going)}</p>
        <h2 className={`jcard__title${noResult(going) ? ' is-quiet' : ''}`}>{going.dot && <i className={`jcard__dot is-${going.dot}`} aria-hidden="true" />}{going.title}</h2>
        <p className="jcard__line">{going.line}</p>
        {going.line2 && <p className="jcard__line jcard__line--2">{going.line2}</p>}
      </section>

      <section className="jcard" aria-label="Where it slips">
        <p className="jcard__label">Where it slips</p>
        <p className="jcard__line">Three weeks in, this starts to mean something.</p>
      </section>

      <section className="jcard" aria-label="How far">
        <p className="jcard__label">How far</p>
        <p className="jcard__big">{far.big} <small>{far.small}</small></p>
        <div className="jbar" aria-hidden="true">
          {Array.from({ length: far.total }, (_, i) => (
            <i key={i} className={i + 1 < far.week ? 'is-done' : i + 1 === far.week ? 'is-now' : ''} />
          ))}
        </div>
        <p className="jbar__under"><span>Week {Math.min(far.week, far.total)} of {far.total}</span>{far.right && <span>{far.right}</span>}</p>
      </section>
      <div className="jrows">
        <Card>
          <NavRow icon={<Line raw={iScales} />} label="Log weight" value={newestWeight(ctx.j, ctx.today)} onClick={onWeight} />
          {last && <NavRow icon={<Line raw={iRuler} />} label="Last tape check" value={fmtDate(last.day)} onClick={() => onTapeResult(last.key)} />}
        </Card>
      </div>

      <div className="section-head">
        <h2>Your weeks</h2>
        <span>Week {Math.min(far.week, far.total)} of {far.total}</span>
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
