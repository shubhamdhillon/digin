/*
  The day maths and the words that explain it. Numbers stay in here:
  the screen only ever shows days, dates and plain sentences.
  Spec: claude/transformation-app-today-spec.md in the project.
*/
import type { Answers } from '../onboarding/answers'
import { coachOf, coachOn, dayPlan, DAY_NAME, entryOn, shortName, type Coach, type DayPlan } from './plan'
import { addDays, dateOf, daysBetween, dayLog, mondayOf, weekdayOf, type DayLog, type Extra, type Journal } from './log'
import { catOf } from './food'
import { counted, mealTotal, readMeal, rowName } from './meal'
import { trendOf, weightVerdict, type Trend, type WeightVerdict } from './weight'
import { dateModeOf } from '../onboarding/finish'

export type DayState = 'full' | 'part' | 'off' | 'none' | 'open' | 'future' | 'before'

export interface DayEval {
  key: string
  plan: DayPlan
  log: DayLog
  state: DayState
  rest: boolean
  p: number            // progress, 1 is a full day (1 − cost)
  cost: number         // what the day cost, in days (0 or more); the title and the mark come from it
  lost: number         // what it takes off the finish date: 0 for a full day, otherwise the cost
  eaten: number
  over: number
  missed: number       // calories a skipped workout would have burned
  extra: number        // walks and extra sessions
  tooLittle: boolean
  needs: number        // food with no calories yet: it counts as nothing until he gives a number
  calculating: number  // food still being read: today's mark waits for it
  anyLogged: boolean
  unanswered: string[] // meal ids with no answer yet
  skippedWorkout: boolean
  madeUpLater: boolean
  complete: boolean    // every meal answered and the workout settled
  settled: DayState    // the state the day would close with right now
}

export interface Ctx {
  a: Answers
  coach: Coach
  j: Journal
  today: string
  now: number          // minutes since midnight of the app's day
}

export function makeCtx(a: Answers, j: Journal, today: string, now: number): Ctx {
  return { a, coach: coachOf(a), j, today, now }
}

const planCache = new WeakMap<Answers, Record<string, DayPlan>>()
/** The plan for a date: its weekday's meals, with the target and workout weekdays in force on that date (planLog) */
export function planFor(a: Answers, key: string): DayPlan {
  let c = planCache.get(a)
  if (!c) { c = {}; planCache.set(a, c) }
  const w = weekdayOf(key)
  const e = entryOn(a, key)
  const at = e && e !== a.planLog![a.planLog!.length - 1] ? e : null   // the newest entry is the answers as they are
  return (c[`${w}|${at ? at.from : 'now'}`] ??= dayPlan(a, w, at))
}

const loggedAnything = (l: DayLog) =>
  Object.keys(l.meals).length > 0 || l.water > 0 || (l.waterMl ?? 0) > 0 || l.extras.length > 0 || l.walks.length > 0
  || (!!l.workout && l.workout.status !== 'planned')

/** Was this day's skipped workout made up later in the same week? */
function madeUp(ctx: Ctx, key: string): boolean {
  const sunday = addDays(mondayOf(key), 6)
  for (let k = addDays(key, 1); k <= sunday && k <= ctx.today; k = addDays(k, 1)) {
    const w = ctx.j.days[k]?.workout
    if (w?.makeupFor === key && w.status === 'done') return true
  }
  return false
}

/* ---------- The rule for a day ----------
   Food counts against a line: the larger of the target and the plan's meals that day (eating exactly the
   plan is always a full day), plus a margin of 10% of the target. Only what's past the line counts as over.
   A skipped workout counts against the day; walks and extra sessions count for it.
   The cost is all that, in days. Under 0.1 is a full day, and a full day never moves the finish date.
   Up to 0.65 is part of a day; past that, off plan. Eating too little never makes a day worse. */

/** The margin over the line, as a share of the day's target */
export const MARGIN = 0.1
const FULL = 0.1
const PART = 0.65

export const planSum = (plan: DayPlan) => plan.meals.reduce((s, m) => s + m.kcal, 0)
/** The day's plan: the larger of the target and its meals */
export const planLine = (coach: Coach, plan: DayPlan) => Math.max(coach.target, planSum(plan))
/** Where food starts to count as over: the plan, plus the margin */
export const overLine = (coach: Coach, plan: DayPlan) => planLine(coach, plan) + Math.round(MARGIN * coach.target)

/** What a day costs, in days, and how much food went past the line */
export function judge(coach: Coach, plan: DayPlan, eaten: number, missed: number, extra: number): { over: number; cost: number } {
  const over = Math.max(0, eaten - overLine(coach, plan))
  return { over, cost: Math.max(0, (over + missed - extra) / coach.unit) }
}
/** The mark a cost earns */
export const stateOf = (cost: number): 'full' | 'part' | 'off' => (cost < FULL ? 'full' : cost < PART ? 'part' : 'off')
/** What a cost takes off the finish date: nothing for a full day, so the mark and the date always agree */
export const lostOf = (cost: number) => (stateOf(cost) === 'full' ? 0 : cost)

/** What a day's square shows. Today gets a mark only once everything is answered and nothing is still being read. */
export function markOf(e: DayEval): DayEval['state'] {
  if (e.state !== 'open') return e.state
  return e.complete && e.calculating === 0 ? e.settled : 'open'
}

const STATE_WORD: Record<DayEval['state'], string> = {
  full: 'a full day', part: 'part of a day', off: 'off plan', none: 'nothing logged', open: 'today', future: 'still ahead', before: 'before you started',
}
/** What a screen reader says for a day: the same as its square shows */
export function dayWords(e: DayEval): string {
  const mark = markOf(e)
  return e.state === 'open' && mark !== 'open' ? `today, ${STATE_WORD[mark]}` : STATE_WORD[mark]
}

/** The first food on a day that needs calories: a meal's id or an extra's place, so the day sheet can open it */
export type NeedsSpot = { meal: string } | { extra: number }
export function firstNeeds(e: DayEval): NeedsSpot | null {
  for (const m of e.plan.meals) {
    const l = e.log.meals[m.id]
    if (l && l.status !== 'skip' && mealTotal(readMeal(m, l)).needs > 0) return { meal: m.id }
  }
  const i = e.log.extras.findIndex(x => x.pending?.stuck)
  return i >= 0 ? { extra: i } : null
}

/** An extra's calories. Food the reader couldn't finish counts as nothing (old logs kept an assumed 400 on it). */
export const extraKcal = (x: Extra) => (x.pending?.stuck ? 0 : x.kcal ?? 0)

export function evalDay(ctx: Ctx, key: string): DayEval {
  const { j } = ctx
  const coach = coachOn(ctx.a, ctx.coach, key)   // the numbers in force that day: a later change never rewrites it
  const plan = planFor(ctx.a, key)
  const log = dayLog(j, key)
  const rest = !plan.workout
  const open = key === ctx.today
  const base = {
    key, plan, log, rest, p: 1, cost: 0, lost: 0, eaten: 0, over: 0, missed: 0, extra: 0,
    tooLittle: false, needs: 0, calculating: 0, anyLogged: loggedAnything(log), unanswered: [] as string[], skippedWorkout: false, madeUpLater: false,
    complete: false, settled: 'open' as DayState,
  }
  if (key > ctx.today) return { ...base, state: 'future' }
  // Before the journey starts nothing is scored, except that today (a practice day) can still be looked at
  if (key < j.start && !open) return { ...base, state: 'before' }

  const unanswered = plan.meals.filter(m => !log.meals[m.id]).map(m => m.id)
  let eaten = 0, needs = 0, calculating = 0
  for (const m of plan.meals) {
    const l = log.meals[m.id]
    if (!l) { if (!open) eaten += m.kcal; continue }     // forgot to tap: counted as planned
    if (l.status === 'skip') continue
    // The same total the meal sheet shows
    const t = mealTotal(readMeal(m, l))
    eaten += t.kcal
    needs += t.needs
    calculating += t.calculating
  }
  for (const x of log.extras) {
    eaten += extraKcal(x)
    if (x.pending?.stuck) needs++
    else if (x.pending) calculating++
  }

  let missed = 0, extra = 0, skippedWorkout = false, madeUpLater = false
  const w = log.workout
  if (plan.workout) {
    const done = w?.status === 'done' || w?.status === 'excused'
    if (!done) {
      madeUpLater = madeUp(ctx, key)
      const skipped = w?.status === 'skip' || (!open && w?.status !== 'excused')
      if (skipped && !madeUpLater) { missed = coach.workoutKcal; skippedWorkout = true }
    }
  } else if (w?.status === 'done' && !w.makeupFor) {
    extra += coach.workoutKcal
  }
  extra += log.walks.reduce((s, x) => s + x.min * coach.walkPerMin, 0)

  if (!open && !base.anyLogged) {
    return { ...base, state: 'none', p: 0, cost: 1, lost: 1, unanswered }
  }
  const { over, cost } = judge(coach, plan, eaten, missed, extra)
  const allAnswered = unanswered.length === 0
  // Only for the day sheet's words: eating too little never changes the mark.
  // Food still needing calories may be the whole gap, so it never reads as eating too little.
  const tooLittle = (!open || allAnswered) && base.anyLogged && needs === 0 && calculating === 0 && eaten < coach.target * 0.8
  const settled: DayState = stateOf(cost)
  const workoutSettled = !plan.workout || ['done', 'skip', 'excused'].includes(w?.status ?? '') || madeUpLater
  const complete = allAnswered && workoutSettled
  const state: DayState = open ? 'open' : settled
  return { ...base, state, settled, complete, p: 1 - cost, cost, lost: lostOf(cost), eaten, needs, calculating, over, missed, extra, tooLittle, unanswered, skippedWorkout, madeUpLater }
}

/** Where today is heading if the rest goes to plan: what's eaten so far and the meals still to come,
    judged by the same rule as any day. food: something more he's thinking of eating (Can I eat this). */
export function projectToday(ctx: Ctx, food = 0): { eaten: number; over: number; cost: number } {
  const e = evalDay(ctx, ctx.today)
  const remaining = e.plan.meals.filter(m => !e.log.meals[m.id]).reduce((s, m) => s + m.kcal, 0)
  const missed = e.plan.workout && e.log.workout?.status === 'skip' && !e.madeUpLater ? ctx.coach.workoutKcal : 0
  const eaten = e.eaten + remaining + food
  return { eaten, ...judge(ctx.coach, e.plan, eaten, missed, e.extra) }
}

/* Week */
export interface WeekEval {
  monday: string
  index: number        // Week 1, 2, 3
  days: DayEval[]
  good: number
  target: number
  workoutsPlanned: number
  workoutsDone: number
  lost: number         // closed days only
  closed: boolean
}

export function weekIndex(ctx: Ctx, monday: string) {
  return Math.floor(daysBetween(mondayOf(ctx.j.start), monday) / 7) + 1
}

export function evalWeek(ctx: Ctx, monday: string): WeekEval {
  const days = Array.from({ length: 7 }, (_, i) => evalDay(ctx, addDays(monday, i)))
  const scored = days.filter(d => d.state !== 'before')
  const good = days.filter(d => d.state === 'full').length
  const target = Math.min(5, scored.length)
  const workoutsPlanned = scored.filter(d => !d.rest).length
  const workoutsDone = Math.min(workoutsPlanned, days.filter(d => d.log.workout?.status === 'done').length)
  const lost = days.filter(d => ['full', 'part', 'off', 'none'].includes(d.state)).reduce((s, d) => s + d.lost, 0)
  return { monday, index: weekIndex(ctx, monday), days, good, target, workoutsPlanned, workoutsDone, lost, closed: addDays(monday, 6) < ctx.today }
}

/* Journey */
export interface JourneyEval {
  planned: string
  /** The finish date. null when the scale has gone flat or the goal is reached. */
  now: string | null
  /** Days after the planned date (below 0: earlier). From logs, never below 0. */
  late: number
  lostExact: number
  weeksTotal: number
  /** Where the date comes from: logs until week 3 and 3 weekly weights, then weigh-ins (see weight.ts) */
  source: 'logs' | 'weight'
  weight: WeightVerdict
  trend: Trend
}

/** The planned finish: the plan's date, or 12 weeks from the start */
export const plannedOf = (ctx: Ctx) =>
  ctx.coach.plannedFinish && ctx.coach.plannedFinish > ctx.j.start ? ctx.coach.plannedFinish : addDays(ctx.j.start, 83)

/** The finish date Journey's How far shows, and the header's "Last week" reads. Never from the logs: losing fat with
    the app picking the date and the trend judged, the trend's date; otherwise the planned one (his own date, when fixed). */
export function finishShown(ctx: Ctx): string {
  const planned = plannedOf(ctx)
  if (ctx.a.goal !== 'lose' || ctx.a.target === undefined || dateModeOf(ctx.a) === 'fixed') return planned
  const v = weightVerdict(ctx.a, trendOf(ctx.j, ctx.a.weighIn ?? 'mon'), weekIndex(ctx, mondayOf(ctx.today)))
  return v.kind === 'date' ? v.finish : planned
}

export function evalJourney(ctx: Ctx): JourneyEval {
  const planned = plannedOf(ctx)
  let lostExact = 0
  for (let k = ctx.j.start; k < ctx.today; k = addDays(k, 1)) lostExact += evalDay(ctx, k).lost
  const weeksTotal = Math.ceil((daysBetween(mondayOf(ctx.j.start), planned) + 1) / 7)
  const trend = trendOf(ctx.j, ctx.a.weighIn ?? 'mon')
  const weight = weightVerdict(ctx.a, trend, weekIndex(ctx, mondayOf(ctx.today)))
  if (weight.kind === 'logs') {
    const late = Math.max(0, Math.round(lostExact))
    return { planned, now: addDays(planned, late), late, lostExact, weeksTotal, source: 'logs', weight, trend }
  }
  const now = weight.kind === 'date' ? weight.finish : null
  return { planned, now, late: now ? daysBetween(planned, now) : 0, lostExact, weeksTotal, source: 'weight', weight, trend }
}

/** A planned workout this week that was skipped and not made up yet. */
export function owedWorkout(ctx: Ctx): { key: string; name: string } | null {
  const monday = mondayOf(ctx.today)
  for (let k = monday; k < ctx.today; k = addDays(k, 1)) {
    if (k < ctx.j.start) continue
    const e = evalDay(ctx, k)
    if (e.plan.workout && e.skippedWorkout && !e.madeUpLater) {
      const taken = Object.values(ctx.j.days).some(d => d.workout?.makeupFor === k)
      if (!taken || ctx.j.days[ctx.today]?.workout?.makeupFor === k) return { key: k, name: e.plan.workout.name }
    }
  }
  return null
}

/* Words */
/** "Dinner" reads as "dinner" inside a sentence; names like "Meal 3" stay as written. */
export const lower = (raw: string) => { const name = shortName(raw); return /^(breakfast|lunch|snack|dinner|brunch|supper)$/i.test(name) ? name.toLowerCase() : name }

export const dayName = (key: string) => DAY_NAME[weekdayOf(key)]
export const fmtDate = (key: string) => dateOf(key).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
export const fmtShortDate = (key: string) => dateOf(key).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })

export function relDay(ctx: Ctx, key: string): string {
  if (key === ctx.today) return 'Today'
  if (key === addDays(ctx.today, -1)) return 'Yesterday'
  return dayName(key)
}

/** Free time for a walk that fits his day. */
export function walkSlot(ctx: Ctx): string {
  const { now, coach } = ctx
  if (now < coach.workEnd) return 'after work'
  if (now < coach.sleep - 60) return 'after dinner'
  return 'tomorrow after work'
}

const roundTo5 = (m: number) => Math.max(10, Math.ceil(m / 5) * 5)

/** How to win back what a day cost, in minutes he can fit in. */
/** Minutes of walking a day, for a week, that win back one day. */
export function weekWalk(ctx: Ctx): number {
  return Math.min(30, roundTo5(ctx.coach.unit / (7 * ctx.coach.walkPerMin)))
}

export type WayBack = { kind: 'walk'; min: number; slot: string } | { kind: 'two'; min: number } | { kind: 'week'; min: number }
export function wayBack(ctx: Ctx, lost: number): WayBack | null {
  if (lost < 0.1) return null
  const rate = ctx.coach.walkPerMin
  const needed = (lost * ctx.coach.unit) / rate
  if (needed <= 30) return { kind: 'walk', min: roundTo5(needed), slot: walkSlot(ctx) }
  if (needed <= 60) return { kind: 'two', min: Math.min(30, roundTo5(needed / 2)) }
  const perDay = Math.min(30, roundTo5(ctx.coach.unit / (7 * rate)))
  return { kind: 'week', min: perDay }
}

export function dayTitle(e: DayEval): string {
  if (e.state === 'open') return 'Today so far'
  if (e.state === 'none') return `${dayName(e.key)}'s empty`
  if (e.state === 'future') return dayName(e.key)
  return costTitle(e.cost)
}

/** A day's title, always in terms of what it cost */
export function costTitle(cost: number): string {
  if (cost < FULL) return 'A full day'
  if (cost < 0.35) return 'Cost a little'
  if (cost < PART) return 'Cost half a day'
  if (cost < 1.5) return 'Cost you a day'
  return `Cost you ${Math.round(cost)} days`
}

/** One line: the biggest reason the day went the way it did. */
export function dayLine(ctx: Ctx, e: DayEval): string {
  if (e.state === 'future') return e.rest ? 'Rest day. Meals as planned.' : `${e.plan.workout?.name}, meals as planned.`
  if (e.state === 'none') return 'Nothing logged, so it can\'t count.'
  if (e.state === 'open') return todayLine(ctx)
  if (e.tooLittle && e.settled === 'full') return 'You ate well under plan. That doesn\'t speed things up.'
  if (e.settled === 'full') return e.rest ? 'Rest is part of the plan.' : 'Everything went to plan.'
  if (e.missed >= e.over) return e.over < 50 ? 'Meals were spot on. The gym was the part you missed.' : 'The gym was the biggest part you missed.'
  if (e.over < 250) {
    const ex = e.log.extras.at(-1)
    const added = e.plan.meals.flatMap(m => (e.log.meals[m.id] && e.log.meals[m.id].status !== 'skip' ? counted(readMeal(m, e.log.meals[m.id])).added : []))
    const what = ex ? ex.name ?? catOf(ex.cat).short : added.length ? rowName(added[added.length - 1]) : 'The extra'
    return `${what.charAt(0).toUpperCase()}${what.slice(1)} cost a little.`
  }
  return `About ${Math.round(e.over / 50) * 50} calories over.`
}

/** "Lunch, snack and the gym" */
function listOf(items: string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}
const capFirst = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** Where today stands and what keeps it a full day, by the same rule as any day. Never a number. */
export function todayLine(ctx: Ctx): string {
  const e = evalDay(ctx, ctx.today)
  if (e.calculating > 0) return 'Calculating calories.'
  const meals = e.plan.meals.filter(m => !e.log.meals[m.id]).map(m => lower(m.name))
  const gym = !!e.plan.workout && !['done', 'skip', 'excused'].includes(e.log.workout?.status ?? '') && !e.madeUpLater
  if (!meals.length && !gym) return 'Everything\'s in.'
  const ahead = projectToday(ctx)
  if (stateOf(ahead.cost) !== 'full') {
    // Past the margin: what still keeps it from costing more
    if (ahead.over > 0) {
      if (!meals.length) return 'Over today. The gym still helps.'
      return `Over today. Keep ${meals.length <= 2 ? listOf(meals) : 'the rest'} on plan.`
    }
    // Not the food: the gym was skipped
    return meals.length ? `The gym was skipped. Keep ${meals.length <= 2 ? listOf(meals) : 'the rest'} on plan.` : 'The gym was skipped. A walk helps.'
  }
  if (ahead.eaten > planLine(ctx.coach, e.plan)) return 'A little over. Still a full day.'
  const left = [...meals, ...(gym ? ['the gym'] : [])]
  return `On plan so far. ${capFirst(listOf(left))} left.`
}

/** A coach's note for the day sheet, only when it adds something true. */
export function coachNote(ctx: Ctx, e: DayEval): string | null {
  if (e.over >= 500 && (e.key === ctx.today || e.key === addDays(ctx.today, -1))) return 'The scale may jump. That\'s water, it clears in a few days.'
  if (e.skippedWorkout) return 'One missed session won\'t cost you muscle. Weeks off will.'
  if (e.log.workout?.makeupFor) return 'When you train matters less than how much you train each week.'
  return null
}

export interface Header { big: string; small: string }

export function header(ctx: Ctx): Header {
  const { j, today, now } = ctx
  const todayE = evalDay(ctx, today)
  const week = evalWeek(ctx, mondayOf(today))
  const next = todayE.plan.meals.find(m => !todayE.log.meals[m.id])

  if (today < j.start) return { big: 'Your first day', small: 'Get a feel for it. Tomorrow counts.' }
  const morning = now < 12 * 60 && !todayE.anyLogged
  if (morning) {
    if (weekdayOf(today) === 'mon') return { big: 'New week', small: 'One meal at a time.' }
    const yest = addDays(today, -1)
    if (yest >= j.start) {
      const y = evalDay(ctx, yest)
      if (y.state === 'off') return { big: 'Yesterday\'s done', small: 'It happens. Let\'s get today right.' }
      const y2 = addDays(today, -2)
      if (y.state === 'none' && y2 >= j.start && evalDay(ctx, y2).state === 'none') {
        return { big: 'Good to see you', small: 'Your plan\'s still here. Let\'s pick it up.' }
      }
    }
    return { big: 'Good morning', small: next ? `${shortName(next.name)} first. One meal at a time.` : 'One meal at a time.' }
  }
  // From here: the big line is the week, the small line is always today
  const small = todayLine(ctx)
  const daysLeft = daysBetween(today, finishShown(ctx))
  if (daysLeft >= 0 && daysLeft < 7) return { big: 'Last week', small }
  if (week.good >= week.target) return { big: 'Week kept', small }
  return { big: `${week.good} of ${week.target} good days`, small }
}
