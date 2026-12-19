/*
  Weight: the weekly weigh-in, its trend, and the finish date from real weight.

  - Weights are kept in the journal by date (j.weights), one per date. A later entry that day replaces it.
  - Each week has one weight: the one from his weigh-in day, or the nearest day that week that has one.
  - The trend never rests on one reading. Each reading is compared with the straight line through the 4 nearest
    other readings. The one furthest off, if it's more than 1 kg off, is set aside, and the rest are checked again.
    One odd reading is left out wherever it falls, the latest included. A set-aside latest reading comes back if
    the following weeks agree with it.
  - The trend is the straight line (least squares) through the last 4 readings kept: its slope is the rate in kg
    a week, and its value at the latest one is "now".
  - Weeks 1 and 2 never judge. From week 3, with at least 3 weekly weights and a goal to lose weight, the finish
    date comes from the rate and the kg left, never faster than 1% of his trend weight a week.
*/
import type { Answers, Weekday } from '../onboarding/answers'
import { WEEKDAYS } from './plan'
import { addDays, daysBetween, mondayOf, weekdayOf, type Journal } from './log'

export interface Weighing { kg: number; t?: number }

export const MIN_KG = 30
export const MAX_KG = 250
/** A safe week's loss at most: 1% of the trend weight */
export const SAFE_SHARE = 0.01
/** Less than this lost over the last 3 weekly points is flat */
export const FLAT_KG = 0.2

/** A weight he typed, if it's one we take: 30 to 250 kg, one decimal at most. A comma works as the point. */
export function readKg(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (!/^\d{2,3}(\.\d)?$/.test(t)) return null
  const kg = Number(t)
  return kg >= MIN_KG && kg <= MAX_KG ? kg : null
}
/** Keeps a weight in range, at one decimal */
export const clampKg = (kg: number) => Math.min(MAX_KG, Math.max(MIN_KG, Math.round(kg * 10) / 10))
/** "82.4" */
export const fmtKg = (kg: number) => (Math.round(kg * 10) / 10).toFixed(1)

/** Saves a weight for a date. The same date again replaces it. */
export function withWeight(j: Journal, key: string, kg: number): Journal {
  return { ...j, weights: { ...j.weights, [key]: { kg: clampKg(kg) } } }
}

export interface WeekWeight { monday: string; key: string; kg: number }

/** One weight per week: the weigh-in day's, or the nearest day that week that has one (the earlier on a tie) */
export function weeklyWeights(j: Journal, day: Weekday = 'mon'): WeekWeight[] {
  const want = WEEKDAYS.indexOf(day)
  const best = new Map<string, WeekWeight & { off: number }>()
  for (const [key, w] of Object.entries(j.weights ?? {})) {
    const monday = mondayOf(key)
    const off = Math.abs(WEEKDAYS.indexOf(weekdayOf(key)) - want)
    const cur = best.get(monday)
    if (!cur || off < cur.off || (off === cur.off && key < cur.key)) best.set(monday, { monday, key, kg: w.kg, off })
  }
  return [...best.values()].sort((a, b) => (a.monday < b.monday ? -1 : 1)).map(({ monday, key, kg }) => ({ monday, key, kg }))
}

/** How far a reading may sit off the line through its neighbours before it's set aside */
export const ODD_KG = 1

/** Which readings are kept (see the top of this file). x: weeks, kg: the readings. */
export function keptReadings(x: number[], kg: number[]): boolean[] {
  const keep = kg.map(() => true)
  for (;;) {
    const idx = keep.flatMap((k, i) => (k ? [i] : []))
    if (idx.length < 3) return keep
    let worst = -1, off = ODD_KG
    for (const i of idx) {
      const near = idx.filter(k => k !== i).sort((a, b) => Math.abs(x[a] - x[i]) - Math.abs(x[b] - x[i])).slice(0, 4)
      const line = fit(near.map(k => x[k]), near.map(k => kg[k]))
      const d = Math.abs(kg[i] - line.at(x[i]))
      if (d > off) { off = d; worst = i }
    }
    if (worst < 0) return keep
    keep[worst] = false
  }
}

/** The straight line through the points: its slope per unit of x, and its value at x */
function fit(x: number[], y: number[]): { slope: number; at: (v: number) => number } {
  const n = x.length
  const mx = x.reduce((s, v) => s + v, 0) / n, my = y.reduce((s, v) => s + v, 0) / n
  let num = 0, den = 0
  for (let i = 0; i < n; i++) { num += (x[i] - mx) * (y[i] - my); den += (x[i] - mx) ** 2 }
  const slope = den ? num / den : 0
  return { slope, at: v => my + slope * (v - mx) }
}

export interface Trend {
  weeks: WeekWeight[]
  kept: boolean[]         // per week: false for a reading set aside as odd
  now: number | null      // the trend's value at the latest reading kept
  rate: number            // kg lost a week, over the last 4 readings kept (below 0: gaining)
  flat: boolean           // less than FLAT_KG lost along the line through the last 3 readings kept
}

export function trendOf(j: Journal, day: Weekday = 'mon'): Trend {
  const weeks = weeklyWeights(j, day)
  if (!weeks.length) return { weeks, kept: [], now: null, rate: 0, flat: false }
  const xs = weeks.map(w => daysBetween(weeks[0].monday, w.monday) / 7)
  const kept = keptReadings(xs, weeks.map(w => w.kg))
  const x = xs.filter((_, i) => kept[i]), kg = weeks.filter((_, i) => kept[i]).map(w => w.kg)
  const n = kg.length
  const last = x[n - 1]
  if (n < 2) return { weeks, kept, now: kg[0], rate: 0, flat: false }
  const four = fit(x.slice(-4), kg.slice(-4))
  const three = fit(x.slice(-3), kg.slice(-3))
  const flat = n >= 3 && -three.slope * (last - x[n - 3]) < FLAT_KG
  return { weeks, kept, now: four.at(last), rate: -four.slope, flat }
}

/** Where the finish date comes from */
export type WeightVerdict =
  | { kind: 'logs'; early: boolean }                     // early: weigh-ins will set it from week 3
  | { kind: 'date'; finish: string }
  | { kind: 'flat' }
  | { kind: 'reached'; target: number }

/** week: this week's number (1 is the first). Only a goal to lose weight, with a goal weight, is judged by the scale. */
export function weightVerdict(a: Answers, t: Trend, week: number): WeightVerdict {
  const judged = a.goal === 'lose' && a.target !== undefined
  if (!judged) return { kind: 'logs', early: false }
  if (week < 3 || t.weeks.length < 3 || t.now === null) return { kind: 'logs', early: true }
  if (t.now <= a.target!) return { kind: 'reached', target: a.target! }
  if (t.flat || t.rate <= 0) return { kind: 'flat' }
  const rate = Math.min(t.rate, SAFE_SHARE * t.now)
  const left = t.now - a.target!
  const last = t.weeks[t.weeks.length - 1].key
  return { kind: 'date', finish: addDays(last, Math.ceil((left / rate) * 7)) }
}

/** The weigh-in card on Today: on his weigh-in day until a weight is saved; missed, once more the next day. */
export function weighCard(j: Journal, today: string, day: Weekday = 'mon'): 'due' | 'missed' | null {
  const has = (key: string) => !!j.weights?.[key]
  if (weekdayOf(today) === day) return has(today) ? null : 'due'
  const yest = addDays(today, -1)
  if (weekdayOf(yest) === day && !has(yest) && !has(today)) return 'missed'
  return null
}

/** The latest weight before this week, for "Last week 82.4 kg". null when there's none. */
export function lastBefore(j: Journal, today: string): { key: string; kg: number; lastWeek: boolean } | null {
  const monday = mondayOf(today)
  const keys = Object.keys(j.weights ?? {}).filter(k => k < monday).sort()
  const key = keys[keys.length - 1]
  return key ? { key, kg: j.weights![key].kg, lastWeek: key >= addDays(monday, -7) } : null
}

/** The latest weight he saved, or null */
/** The first weigh-in he logged, or null */
export function firstWeight(j: Journal): number | null {
  const keys = Object.keys(j.weights ?? {}).sort()
  return keys.length ? j.weights![keys[0]].kg : null
}

/** Journey's Start and Now. Start: saved once when the journey began (older accounts: the first weigh-in, or the
    setup weight). Now: the weigh-in trend, or with no weigh-ins his weight from setup or the You page. */
export function startAndNow(a: Answers, j: Journal): { start: number; now: number } {
  return {
    start: a.startKg ?? firstWeight(j) ?? a.weight,
    now: trendOf(j, a.weighIn ?? 'mon').now ?? latestWeight(j) ?? a.weight,
  }
}

export function latestWeight(j: Journal): number | null {
  const keys = Object.keys(j.weights ?? {}).sort()
  return keys.length ? j.weights![keys[keys.length - 1]].kg : null
}
