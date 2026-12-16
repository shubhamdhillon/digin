/*
  The day maths and the words that explain it. Numbers stay in here:
  the screen only ever shows days, dates and plain sentences.
  Spec: claude/transformation-app-today-spec.md in the project.
*/
import type { Answers } from '../onboarding/answers'
import { coachOf, dayPlan, DAY_NAME, shortName, type Coach, type DayPlan, type Weekday } from './plan'
import { addDays, dateOf, daysBetween, dayLog, mondayOf, weekdayOf, type DayLog, type Extra, type Journal } from './log'
import { catOf } from './food'
import { counted, mealTotal, readMeal, rowName } from './meal'

export type DayState = 'full' | 'part' | 'off' | 'none' | 'open' | 'future' | 'before'

export interface DayEval {
  key: string
  plan: DayPlan
  log: DayLog
  state: DayState
  rest: boolean
  p: number            // progress, 1 is a full day
  lost: number         // 1 − p, never below 0
  eaten: number
  over: number
  missed: number       // calories a skipped workout would have burned
  extra: number        // walks and extra sessions
  tooLittle: boolean
  needs: number        // food with no calories yet: it counts as nothing until he gives a number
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

const planCache = new WeakMap<Answers, Partial<Record<Weekday, DayPlan>>>()
export function planFor(a: Answers, key: string): DayPlan {
  let c = planCache.get(a)
  if (!c) { c = {}; planCache.set(a, c) }
  const w = weekdayOf(key)
  return (c[w] ??= dayPlan(a, w))
}

const loggedAnything = (l: DayLog) =>
  Object.keys(l.meals).length > 0 || l.water > 0 || l.extras.length > 0 || l.walks.length > 0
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

/** An extra's calories. Food the reader couldn't finish counts as nothing (old logs kept an assumed 400 on it). */
export const extraKcal = (x: Extra) => (x.pending?.stuck ? 0 : x.kcal ?? 0)

export function evalDay(ctx: Ctx, key: string): DayEval {
  const { coach, j } = ctx
  const plan = planFor(ctx.a, key)
  const log = dayLog(j, key)
  const rest = !plan.workout
  const open = key === ctx.today
  const base = {
    key, plan, log, rest, p: 1, lost: 0, eaten: 0, over: 0, missed: 0, extra: 0,
    tooLittle: false, needs: 0, anyLogged: loggedAnything(log), unanswered: [] as string[], skippedWorkout: false, madeUpLater: false,
    complete: false, settled: 'open' as DayState,
  }
  if (key > ctx.today) return { ...base, state: 'future' }
  // Before the journey starts nothing is scored, except that today (a practice day) can still be looked at
  if (key < j.start && !open) return { ...base, state: 'before' }

  const unanswered = plan.meals.filter(m => !log.meals[m.id]).map(m => m.id)
  let eaten = 0, needs = 0
  for (const m of plan.meals) {
    const l = log.meals[m.id]
    if (!l) { if (!open) eaten += m.kcal; continue }     // forgot to tap: counted as planned
    if (l.status === 'skip') continue
    // The same total the meal sheet shows
    const t = mealTotal(readMeal(m, l))
    eaten += t.kcal
    needs += t.needs
  }
  for (const x of log.extras) {
    eaten += extraKcal(x)
    if (x.pending?.stuck) needs++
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
    return { ...base, state: 'none', p: 0, lost: 1, unanswered }
  }
  const over = Math.max(0, eaten - coach.target)
  const p = Math.min(1, 1 - (over + missed - extra) / coach.unit)
  const allAnswered = unanswered.length === 0
  // Food still needing calories may be the whole gap, so it never reads as eating too little
  const tooLittle = (!open || allAnswered) && base.anyLogged && needs === 0 && eaten < coach.target * 0.8
  let settled: DayState = p >= 0.9 ? 'full' : p > 0.35 ? 'part' : 'off'
  if (settled === 'full' && tooLittle) settled = 'part'
  const workoutSettled = !plan.workout || ['done', 'skip', 'excused'].includes(w?.status ?? '') || madeUpLater
  const complete = allAnswered && workoutSettled
  const state: DayState = open ? 'open' : settled
  return { ...base, state, settled, complete, p, lost: Math.max(0, 1 - p), eaten, needs, over, missed, extra, tooLittle, unanswered, skippedWorkout, madeUpLater }
}

/** Where today is heading if the rest goes to plan. */
export function projectToday(ctx: Ctx): number {
  const e = evalDay(ctx, ctx.today)
  const remaining = e.plan.meals.filter(m => !e.log.meals[m.id]).reduce((s, m) => s + m.kcal, 0)
  const over = Math.max(0, e.eaten + remaining - ctx.coach.target)
  const missed = e.plan.workout && e.log.workout?.status === 'skip' ? ctx.coach.workoutKcal : 0
  return Math.min(1, 1 - (over + missed - e.extra) / ctx.coach.unit)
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
export interface JourneyEval { planned: string; now: string; late: number; lostExact: number; weeksTotal: number }

export function evalJourney(ctx: Ctx): JourneyEval {
  const planned = ctx.coach.plannedFinish && ctx.coach.plannedFinish > ctx.j.start
    ? ctx.coach.plannedFinish : addDays(ctx.j.start, 83)
  let lostExact = 0
  for (let k = ctx.j.start; k < ctx.today; k = addDays(k, 1)) lostExact += evalDay(ctx, k).lost
  const late = Math.max(0, Math.round(lostExact))
  return {
    planned, now: addDays(planned, late), late, lostExact,
    weeksTotal: Math.ceil((daysBetween(mondayOf(ctx.j.start), planned) + 1) / 7),
  }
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
  if (e.lost < 0.1) return 'A full day'
  if (e.lost < 0.35) return 'Most of a day'
  if (e.lost < 0.65) return 'Half a day'
  if (e.lost < 1.5) return 'Cost you a day'
  return `Cost you ${Math.round(e.lost)} days`
}

/** One line: the biggest reason the day went the way it did. */
export function dayLine(ctx: Ctx, e: DayEval): string {
  if (e.state === 'future') return e.rest ? 'Rest day. Meals as planned.' : `${e.plan.workout?.name}, meals as planned.`
  if (e.state === 'none') return 'Nothing logged, so it can\'t count.'
  if (e.state === 'open') {
    const left = e.plan.meals.filter(m => !e.log.meals[m.id])
    if (projectToday(ctx) <= 0.35) return 'Keep the rest on plan.'
    if (!left.length) return e.plan.workout && e.log.workout?.status !== 'done' ? `${e.plan.workout.name} is all that's left.` : 'Everything\'s in.'
    if (left.length === 1) return `Keep ${lower(left[0].name)} on plan.`
    if (left.length === 2) return `Keep ${lower(left[0].name)} and ${lower(left[1].name)} on plan.`
    return 'One meal at a time.'
  }
  if (e.tooLittle && e.lost < 0.1) return 'You ate well under plan. That doesn\'t speed things up.'
  if (e.lost < 0.1) return e.rest ? 'Rest is part of the plan.' : 'Everything went to plan.'
  if (e.missed >= e.over) return e.over < 50 ? 'Meals were spot on. The gym was the part you missed.' : 'The gym was the biggest part you missed.'
  if (e.over < 250) {
    const ex = e.log.extras.at(-1)
    const added = e.plan.meals.flatMap(m => (e.log.meals[m.id] && e.log.meals[m.id].status !== 'skip' ? counted(readMeal(m, e.log.meals[m.id])).added : []))
    const what = ex ? ex.name ?? catOf(ex.cat).short : added.length ? rowName(added[added.length - 1]) : 'The extra'
    return `${what.charAt(0).toUpperCase()}${what.slice(1)} cost a little.`
  }
  return `About ${Math.round(e.over / 50) * 50} calories over.`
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
  const journey = evalJourney(ctx)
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
  if (todayE.anyLogged && projectToday(ctx) <= 0.35) return { big: 'A harder day', small: 'It happens. Keep the rest on plan.' }
  const workoutSettled = !todayE.plan.workout || ['done', 'excused'].includes(todayE.log.workout?.status ?? '')
  if (todayE.unanswered.length === 0 && workoutSettled && projectToday(ctx) >= 0.9) {
    return { big: 'Today\'s a good day', small: 'You\'ve done enough for it to count.' }
  }
  const daysLeft = daysBetween(today, journey.now)
  if (daysLeft >= 0 && daysLeft < 7) {
    const k = Math.max(0, week.target - week.good)
    return { big: 'Last week', small: k ? `${k} more good ${k === 1 ? 'day' : 'days'} and you're done.` : 'You\'re nearly there.' }
  }
  if (week.good >= week.target) return { big: 'Week kept', small: 'Everything from here is a bonus.' }
  const elapsed = week.days.filter(d => d.key < today && d.state !== 'before').length
  const onPace = week.good >= Math.floor((elapsed * week.target) / 7)
  return { big: `${week.good} of ${week.target} good days`, small: onPace ? 'You\'re doing well this week.' : 'Still time to keep this week.' }
}
