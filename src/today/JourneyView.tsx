/* Journey: where you stand. The finish date first, then every week, newest on top. */
import { Flag } from './Art'
import { DaySquare } from './Week'
import { addDays, daysBetween, mondayOf } from './log'
import { evalJourney, evalWeek, fmtDate, weekIndex, weekWalk, type Ctx, type JourneyEval } from './score'
import { ICON } from './palette'
import { NavRow, QuietLink } from './kit'
import { Line, YouButton } from './YouView'
import { TapeCard } from './TodayView'
import { lastCheck } from './tape'
import iRuler from '@phosphor-icons/core/assets/regular/ruler.svg?raw'
import { kgLeft } from './you'
import { fmtKg, startAndNow } from './weight'

export function JourneyView({ ctx, me, onYou, onWeek, onWeight, onTape, onTapeResult }: {
  ctx: Ctx; me: string; onYou: () => void; onWeek: (monday: string) => void; onWeight: () => void
  /** The open tape check's sheet; a past check's result */
  onTape: () => void; onTapeResult: (key: string) => void
}) {
  const last = lastCheck(ctx.j)
  const jr = evalJourney(ctx)
  const thisMonday = mondayOf(ctx.today)
  const firstMonday = mondayOf(ctx.j.start)
  const weeks: string[] = []
  for (let m = thisMonday; m >= firstMonday; m = addDays(m, -7)) weeks.push(m)
  if (!weeks.length) weeks.push(firstMonday)
  const logs = jr.source === 'logs'
  const perDay = logs && jr.late > 0 ? weekWalk(ctx) : 0
  const early = weekIndex(ctx, thisMonday) <= 2
  const v = jr.weight
  return (
    <div className="journey">
      <div className="journey__top">
        <h1 className="journey__title">Journey</h1>
        <YouButton name={me} onClick={onYou} />
      </div>
      <TapeCard ctx={ctx} onOpen={onTape} />
      <section className="jhero">
        <Flag size={52} color={ICON.accent} />
        {v.kind === 'reached'
          ? <p className="jhero__reached">You've reached {fmtKg(v.target).replace(/\.0$/, '')} kg.</p>
          : v.kind === 'flat'
            ? <p className="jhero__flat">The scale hasn't moved in 3 weeks. Your logs say on plan, so something's slipping past them. Oil, drinks and weekends are the usual ones.</p>
            : jr.now && (
              <>
                <p className="jhero__label">Finish by</p>
                <p className="jhero__date">{fmtDate(jr.now)}</p>
                {jr.late > 0
                  ? <p className="jhero__late">{jr.late} {jr.late === 1 ? 'day' : 'days'} later</p>
                  : jr.late < 0
                    ? <p className="jhero__ontime">{-jr.late} {jr.late === -1 ? 'day' : 'days'} earlier</p>
                    : <p className="jhero__ontime">Right on time</p>}
                {jr.late !== 0 && <p className="jhero__planned">Planned for {fmtDate(jr.planned)}</p>}
                {perDay > 0 && <p className="jhero__way">Walk {perDay} min a day this week to win a day back.</p>}
                {v.kind === 'logs' && v.early && <p className="jhero__way">From week 3, your weigh-ins set this date.</p>}
                {v.kind === 'logs' && !v.early && jr.late === 0 && early && <p className="jhero__way">Give it 2 to 3 weeks. Bodies are slow to show it.</p>}
              </>
            )}
        {v.kind !== 'reached' && v.kind !== 'flat' && <p className="jhero__source">{logs ? 'Based on your logs' : 'Based on your weigh-ins'}</p>}
      </section>

      <WeightSection ctx={ctx} jr={jr} onWeight={onWeight} />
      {last && <NavRow icon={<Line raw={iRuler} />} label="Last tape check" value={fmtDate(last.day)} onClick={() => onTapeResult(last.key)} />}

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

/** Start (saved once, never moved), now (the trend; with no weigh-ins, his weight from setup or the You page), goal,
    and the weekly points as a small line. No daily chart, no verdict. */
function WeightSection({ ctx, jr, onWeight }: { ctx: Ctx; jr: JourneyEval; onWeight: () => void }) {
  const t = jr.trend
  const goal = ctx.a.target
  const kg = (n: number) => `${fmtKg(n)} kg`
  const { start, now } = startAndNow(ctx.a, ctx.j)
  const left = kgLeft(ctx.a.goal, goal, now)
  return (
    <section className="jweight" aria-label="Weight">
      <div className="section-head"><h2>Weight</h2></div>
      <div className="jweight__nums">
        <span><em>Start</em><b>{kg(start)}</b></span>
        <span><em>Now</em><b>{kg(now)}</b></span>
        {goal !== undefined && <span><em>Goal</em><b>{kg(goal)}</b>{left && <small>{left}</small>}</span>}
      </div>
      {t.weeks.length >= 2 && <WeightLine x={t.weeks.map(w => w.monday)} kept={t.kept} kg={t.weeks.map(w => w.kg)} />}
      <QuietLink onClick={onWeight}>Log weight</QuietLink>
    </section>
  )
}

/** The weekly weigh-ins as dots, and a line through the ones kept (an odd reading is a dot off the line) */
function WeightLine({ x, kept, kg }: { x: string[]; kept: boolean[]; kg: number[] }) {
  const W = 300, H = 64, P = 6
  const days = x.map(k => daysBetween(x[0], k))
  const span = Math.max(1, days[days.length - 1])
  const lo = Math.min(...kg), hi = Math.max(...kg)
  const range = Math.max(1, hi - lo)
  const px = (d: number) => P + ((W - 2 * P) * d) / span
  const py = (v: number) => P + ((H - 2 * P) * (hi - v)) / range
  const line = kg.flatMap((v, i) => (kept[i] ? [`${px(days[i]).toFixed(1)} ${py(v).toFixed(1)}`] : [])).map((p, i) => `${i ? 'L' : 'M'}${p}`).join(' ')
  return (
    <svg className="jweight__line" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={line} fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      {kg.map((v, i) => <circle key={x[i]} cx={px(days[i])} cy={py(v)} r="3" />)}
    </svg>
  )
}
