/*
  What a day should look like, read from the setup answers and the plan.
  Meals with times and dishes, the workout week, water and the numbers the
  day maths needs. Nothing here is saved: it's rebuilt from the answers.
*/
import { buildPlan, burnOf } from '../onboarding/plan'
import { containerMl, type Answers, type PlanEntry } from '../onboarding/answers'
import type { PlanMeal } from '../lib/readPlan'
import { HUE } from './palette'

export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'
export const WEEKDAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
export const DAY_NAME: Record<Weekday, string> = {
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
}

export type MealIcon = 'sun-horizon' | 'coffee' | 'bowl-food' | 'orange-slice' | 'cooking-pot' | 'moon-stars'
export const MEAL_COLOR: Record<MealIcon, string> = {
  'sun-horizon': HUE.amber, 'coffee': HUE.ochre, 'bowl-food': HUE.orange,
  'orange-slice': HUE.green, 'cooking-pot': HUE.pink, 'moon-stars': HUE.violet,
}

export interface MealPlan {
  id: string
  name: string
  time: number        // minutes after midnight
  dish: string        // what to eat, short
  portions: string    // the items as written
  items: string[]     // the same, one line each: the rows of the meal sheet
  kcal: number
  icon: MealIcon
}

export interface WorkoutPlan { name: string; time: number; moves?: string[] }   // moves: the exercises, when the plan lists them

export interface DayPlan {
  meals: MealPlan[]
  workout: WorkoutPlan | null   // null on a rest day
}

export interface Coach {
  burn: number         // what he burns on a usual day (burnOf), rounded to 10: the number setup shows
  target: number       // calories a day
  unit: number         // calories in one day of progress
  workoutKcal: number  // one session
  walkPerMin: number   // calories a minute of brisk walking
  waterGoal: number    // ml a day: the plan's own amount (waterGoalMl), whatever he drinks from
  waterUsual: number   // ml one tap adds: his usual size
  wake: number
  sleep: number
  workStart: number
  workEnd: number
  gymTime: number
  workoutsMin: number  // fewest sessions a week the goal needs
  plannedFinish?: string
}

/** Minutes since midnight. Times before 4 am belong to the evening before, so they count past 24:00. */
const clampMin = (m: number) => { const t = ((Math.round(m) % 1440) + 1440) % 1440; return t < 240 ? t + 1440 : t }

function iconFor(time: number): MealIcon {
  if (time < 10 * 60 + 30) return 'sun-horizon'
  if (time < 12 * 60 + 30) return 'coffee'
  if (time < 15 * 60 + 30) return 'bowl-food'
  if (time < 18 * 60 + 30) return 'orange-slice'
  if (time < 21 * 60) return 'cooking-pot'
  return 'moon-stars'
}

function timeOf(m: PlanMeal, a: Answers, i: number, n: number): number {
  if (m.time && /^\d{1,2}:\d{2}$/.test(m.time)) {
    const [h, min] = m.time.split(':').map(Number)
    return clampMin(h * 60 + min)
  }
  switch (m.anchor) {
    case 'before-gym': return clampMin(a.gymTime - 45)
    case 'after-gym': return clampMin(a.gymTime + 90)
    case 'morning': return clampMin(a.wake + 60)
    case 'midday': return 13 * 60 + 30
    case 'afternoon': return 17 * 60
    case 'evening': return 19 * 60 + 30
    case 'night': return clampMin(Math.min(a.sleep - 120, 22 * 60))
    default: {
      const first = a.wake + 60, last = Math.min(a.sleep - 120, 22 * 60)
      return clampMin(first + ((last - first) * i) / Math.max(1, n - 1))
    }
  }
}

const mid = (r?: [number, number]) => (r ? Math.round((r[0] + r[1]) / 2) : undefined)

/** "Breakfast (Post-Gym)" reads as "Breakfast" on a tile; the full name stays in the meal's sheet. */
export const shortName = (name: string) => name.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim() || name

/** The dish on a tile: the first two things, without the brackets that hold quantities and notes. */
function shortDish(items: string[], options: string[]): string {
  const clean = (t: string) => t.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim()
  const main = items.map(clean).filter(Boolean).slice(0, 2).join(', ')
  if (!main && options.length) return clean(options[0])
  return main
}

/** A supplement or drink with no calories is not a meal. */
const isMeal = (m: PlanMeal) => !(m.calories && m.calories[1] < 40)

function defaultMeals(a: Answers): Omit<MealPlan, 'kcal' | 'id'>[] {
  const t = [clampMin(a.wake + 60), 13 * 60 + 30, 17 * 60, clampMin(Math.min(a.sleep - 150, 21 * 60))]
  return [
    { name: 'Breakfast', time: t[0], dish: '', portions: '', items: [], icon: iconFor(t[0]) },
    { name: 'Lunch', time: t[1], dish: '', portions: '', items: [], icon: iconFor(t[1]) },
    { name: 'Snack', time: t[2], dish: '', portions: '', items: [], icon: iconFor(t[2]) },
    { name: 'Dinner', time: t[3], dish: '', portions: '', items: [], icon: iconFor(t[3]) },
  ]
}

export function targetOf(a: Answers): number {
  return Math.round(buildPlan(a).calories)
}

/** The numbers the day maths needs. */
export function coachOf(a: Answers): Coach {
  const target = targetOf(a)
  const burn = Math.round(burnOf(a) / 10) * 10
  const c = a.container ?? 'glass'   // the same fallback the plan uses for water
  const plan = buildPlan(a)
  return {
    burn,
    target,
    unit: Math.max(250, Math.round(burn - target)),
    workoutKcal: Math.round(3.3 * a.weight),
    walkPerMin: 0.055 * a.weight,
    waterGoal: plan.waterMl,
    waterUsual: containerMl[c],
    // Bedtime after midnight counts past 24:00, like the app's day
    wake: a.wake, sleep: a.sleep < 240 ? a.sleep + 1440 : a.sleep, workStart: a.workStart, workEnd: a.workEnd, gymTime: a.gymTime,
    workoutsMin: 3,
    plannedFinish: a.byDate,
  }
}

/* ---------- The day maths' numbers by date ----------
   A change to his answers counts from the day he makes it. Each change that moves a number adds a dated entry
   (planLog, saved with the answers); every day is judged with the entry in force on that date. */

const r3 = (n: number) => Math.round(n * 1000) / 1000

/** The day maths' numbers for these answers, as an entry from a date */
export function entryOf(a: Answers, from: string): PlanEntry {
  const c = coachOf(a)
  return {
    from, burn: c.burn, target: c.target, unit: c.unit, workoutKcal: c.workoutKcal, walkPerMin: r3(c.walkPerMin),
    days: WEEKDAYS.filter(d => workoutWeek(a)[d]),
  }
}

const sameEntry = (x: PlanEntry, y: PlanEntry) =>
  x.burn === y.burn && x.target === y.target && x.unit === y.unit && x.workoutKcal === y.workoutKcal
  && x.walkPerMin === y.walkPerMin && x.days.join() === y.days.join()

/** His answers after a change, with the plan log brought up to date: when a number moves, an entry from today
    (replacing one already made today). With no log yet, the answers before the change become the first entry. */
export function withPlanEntry(prev: Answers, next: Answers, today: string): Answers {
  const log = prev.planLog?.length ? prev.planLog : [entryOf(prev, '')]
  const now = entryOf(next, today)
  const last = log[log.length - 1]
  if (sameEntry(last, now)) return { ...next, planLog: log }
  return { ...next, planLog: last.from === today ? [...log.slice(0, -1), now] : [...log, now] }
}

/** The entry in force on a date: the last one from on or before it. Days before the log began use the first. */
export function entryOn(a: Answers, key: string): PlanEntry | null {
  const log = a.planLog
  if (!log?.length) return null
  let e = log[0]
  for (const x of log) if (x.from <= key) e = x
  return e
}

/** The numbers to judge a date by. The newest entry is his answers as they are now. */
export function coachOn(a: Answers, coach: Coach, key: string): Coach {
  const e = entryOn(a, key)
  if (!e || e === a.planLog![a.planLog!.length - 1]) return coach
  return { ...coach, burn: e.burn, target: e.target, unit: e.unit, workoutKcal: e.workoutKcal, walkPerMin: e.walkPerMin }
}

const SPREAD: Record<number, Weekday[]> = {
  1: ['mon'], 2: ['mon', 'thu'], 3: ['mon', 'wed', 'fri'], 4: ['mon', 'tue', 'thu', 'fri'],
  5: ['mon', 'tue', 'wed', 'fri', 'sat'], 6: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'], 7: WEEKDAYS,
}

/** Which weekdays have a workout, and what it's called. */
export function workoutWeek(a: Answers): Partial<Record<Weekday, string>> {
  const week: Partial<Record<Weekday, string>> = {}
  const written = a.planDetail?.workout ?? []
  if (written.some(d => !d.rest)) {
    for (const d of written) if (!d.rest) week[d.day] = tidyName(d.focus)
    return week
  }
  const count = a.myWorkoutDays
    ?? { none: 0, some: 2, regular: 4, lots: 5 }[a.workouts ?? 'none']
  for (const d of SPREAD[Math.min(7, Math.max(0, count))] ?? []) week[d] = 'Workout'
  return week
}

function tidyName(focus?: string): string {
  const f = (focus ?? '').trim()
  if (!f) return 'Workout'
  const short = f.split(/[,(/]/)[0].trim()
  const name = short.length > 18 ? 'Workout' : short
  const cap = name.charAt(0).toUpperCase() + name.slice(1)
  return /day$/i.test(cap) || /workout|cardio|run|walk|yoga/i.test(cap) ? cap : `${cap} day`
}

/** The plan for one weekday. at: the dated entry in force that day (its target and workout weekdays), for a past day. */
export function dayPlan(a: Answers, day: Weekday, at?: PlanEntry | null): DayPlan {
  const target = at ? at.target : coachOf(a).target
  const week = workoutWeek(a)
  const name = at ? (at.days.includes(day) ? week[day] ?? 'Workout' : undefined) : week[day]
  const written = (a.planDetail?.meals ?? []).filter(isMeal)
  const rest = !name
  let meals: Omit<MealPlan, 'kcal' | 'id'>[]
  let kcals: (number | undefined)[]
  if (written.length) {
    meals = written.map((m, i) => {
      const time = timeOf(m, a, i, written.length)
      const restDish = rest && m.restDay ? m.restDay : ''
      return {
        name: m.name?.trim() || `Meal ${i + 1}`,
        time,
        dish: restDish || shortDish(m.items, m.options),
        portions: (restDish ? [restDish] : m.items).join(' · '),
        items: restDish ? [restDish] : m.items,
        icon: iconFor(time),
      }
    })
    kcals = written.map(m => mid(m.calories))
  } else {
    meals = defaultMeals(a)
    kcals = meals.map(() => undefined)
  }
  // Calories the plan didn't give are shared out of what's left of the day's target
  const known = kcals.reduce<number>((s, k) => s + (k ?? 0), 0)
  const unknown = kcals.filter(k => k === undefined).length
  const share = unknown ? Math.max(0, target - known) / unknown : 0
  const withKcal = meals.map((m, i) => ({ ...m, kcal: Math.round(kcals[i] ?? share), id: `m${i}` }))
    .sort((x, y) => x.time - y.time)
  const moves = name ? a.planDetail?.workout.find(w => w.day === day && !w.rest)?.exercises : undefined
  return { meals: withKcal, workout: name ? { name, time: a.gymTime, ...(moves?.length ? { moves } : {}) } : null }
}

export const fmtTime = (m: number) => {
  const h = Math.floor(m / 60) % 24, min = m % 60
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${String(min).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}
