/*
  The honest promise at the end of setup. Two kinds of people:
  - a real date (dateMode 'fixed'): the date is fixed, and this says how much can change by then;
  - "pick one for me" ('pick'): the amount is fixed, proposed here, and this works out when.
  Plain maths from the plan's own numbers. Every number on the finish screen comes from finishOf.
*/
import { burnOf, buildPlan } from './plan'
import { PACE_RATE, weeklyLoss } from './planCheck'
import { lowestHealthy, type Answers, type Pace } from './answers'
import { addDays, dateOf, daysBetween } from '../today/log'

/** Weeks the app picks for gaining or recomposing, and the review date for Stay fit */
export const PICK_WEEKS = 12
const MAX_SHARE = 0.01       // never promise more than 1% of body weight a week
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "14 March", or "mid March" when not exact. The year only when it's more than 11 months away. */
export function whenText(key: string, today: string, exact: boolean): string {
  const d = dateOf(key), t = dateOf(today)
  const months = (d.getFullYear() - t.getFullYear()) * 12 + d.getMonth() - t.getMonth()
  const year = months > 11 ? ` ${d.getFullYear()}` : ''
  const month = MONTHS[d.getMonth()]
  if (exact) return `${d.getDate()} ${month}${year}`
  const day = d.getDate()
  return `${day <= 10 ? 'early' : day <= 20 ? 'mid' : 'late'} ${month}${year}`
}

const kgText = (n: number) => String(Math.round(n * 10) / 10)

/** Working towards a real date, or the app picks. An older account with a date and no answer saved counts as a real date. */
export function dateModeOf(a: Answers): 'fixed' | 'pick' | undefined {
  return a.dateMode ?? (a.byDate ? 'fixed' : undefined)
}

/** The finish as it's worded now: his own date to the day ("14 March"), one the app picked by part of the month ("mid March") */
export function finishText(a: Answers, today: string): string | null {
  if (!a.byDate) return null
  return whenText(a.byDate, today, dateModeOf(a) !== 'pick')
}

/** The You page's date question opens with what's saved (an older account with only a date: "Yes, I have a date") */
export function dateDraft(a: Answers): Answers {
  return { ...a, dateMode: dateModeOf(a) }
}

/** The same answer again: the same choice, and for a real date the same date. The promise never moves unless he
    chooses a new answer, so confirming "pick one for me" again works nothing out again. */
export function sameFinishAnswer(a: Answers, patch: Partial<Answers>): boolean {
  const mode = patch.dateMode ?? dateModeOf(a)
  if (mode !== dateModeOf(a)) return false
  return mode === 'pick' || (patch.byDate ?? a.byDate) === a.byDate
}

/** The second button on "Your new finish": "Keep 14 March", "Keep mid March" */
export function keepText(a: Answers, today: string): string {
  const now = finishText(a, today)
  return now ? `Keep ${now}` : 'Keep as it is'
}

/** Kilos a week in words, to 0.1: "0.6", or "0.2–0.3" */
const perWeek = (lo: number, hi = lo) => {
  const r = (n: number) => Math.max(0.1, Math.round(n * 10) / 10).toFixed(1)
  return r(lo) === r(hi) ? r(lo) : `${r(lo)}–${r(hi)}`
}
const PACE_WORDS: Record<Pace, string> = { easy: 'an easy pace', steady: 'a steady pace', hard: 'a hard pace' }
/** "5–7 kg", or "6 kg" when the ends meet */
const range = (lo: number, hi: number, unit: string) => (lo === hi ? `${lo} ${unit}` : `${lo}–${hi} ${unit}`)

/** Waist lost for a kilo range: 0.7 to 1.0 cm a kilo, in his unit, whole numbers */
function waistLine(a: Answers, kgLo: number, kgHi: number): string {
  if (a.waistKnown === false) return ''
  const inches = a.waistUnit === 'in'
  const per = inches ? 1 / 2.54 : 1
  const lo = Math.floor(kgLo * 0.7 * per), hi = Math.ceil(kgHi * 1.0 * per)
  if (hi <= 0) return ''
  return `and ${range(Math.max(0, lo), hi, inches ? 'in' : 'cm')} off your waist`
}

/** The plan's own expected loss a week, in kg: from its calories and his burn, capped at 1% of his weight.
    A made plan in pick mode runs at the pace he chose, which is what its calories were made from. */
export function weeklyOf(a: Answers, pace?: Pace): number {
  const cap = a.weight * MAX_SHARE
  if (pace || (a.planSource === 'make' && dateModeOf(a) === 'pick' && a.goal === 'lose')) {
    return Math.min(cap, (PACE_RATE[pace ?? a.pace ?? 'steady'] / 100) * a.weight)
  }
  const [lo, hi] = weeklyLoss(a, buildPlan(a).calories, burnOf(a))
  return Math.min(cap, (lo + hi) / 2)
}

export interface Finish {
  lead: string
  big: string
  sub: string
  /** Why it's that much: the rate behind it ("At a steady pace, about 0.6 kg a week"). Empty when nothing is lost or gained. */
  why: string
  /** The finish date to save in pick mode (yyyy-mm-dd), or null when nothing is promised by a date */
  date: string | null
  /** The goal weight to save in pick mode, or null for none */
  target: number | null
  /** Pick mode on a made plan, losing fat: each pace and when it finishes */
  paces?: { pace: Pace; name: string; when: string }[]
}

const PACES: [Pace, string][] = [['easy', 'Easy'], ['steady', 'Steady'], ['hard', 'Hard']]

/** What can change, and by when. Null for Stay fit, which has nothing to promise. */
export function finishOf(a: Answers, today: string): Finish | null {
  if (!a.goal || a.goal === 'steady' || a.goal === 'better') return null
  const fixed = dateModeOf(a) === 'fixed' && !!a.byDate
  const weeks = fixed ? Math.max(0, daysBetween(today, a.byDate!)) / 7 : PICK_WEEKS
  const lead = (verb: string) => fixed ? `By ${whenText(a.byDate!, today, true)}, you can ${verb}` : `In ${PICK_WEEKS} weeks, you can ${verb}`
  const twelve = addDays(today, PICK_WEEKS * 7)

  // Gaining and recomposing: 0.25% to 0.5% of body weight a week
  if (a.goal === 'muscle' || a.goal === 'recomp') {
    const lo = Math.floor(weeks * 0.0025 * a.weight), hi = Math.max(lo, Math.ceil(weeks * 0.005 * a.weight))
    return {
      lead: lead(a.goal === 'muscle' ? 'gain' : 'lose'),
      big: range(lo, hi, 'kg'),
      sub: a.goal === 'recomp' ? waistLine(a, lo, hi) : '',
      why: `About ${perWeek(0.0025 * a.weight, 0.005 * a.weight)} kg a week`,
      date: fixed ? null : twelve, target: null,
    }
  }

  // Losing fat. Never below a healthy weight for his height (BMI 18.5).
  const room = a.weight - lowestHealthy(a.height)
  const holds = (line: string): Finish => ({ lead: line, big: `${kgText(a.weight)} kg`, sub: '', why: '', date: fixed ? null : twelve, target: null })

  if (fixed) {
    const weekly = weeklyOf(a)
    if (weekly <= 0) return holds(`By ${whenText(a.byDate!, today, true)}, you'll stay at about`)
    const kg = weeks * weekly
    const hi = Math.max(0, Math.min(Math.ceil(kg * 1.2), Math.floor(room)))
    const lo = Math.min(Math.floor(kg * 0.8), hi)
    return { lead: lead('lose'), big: range(lo, hi, 'kg'), sub: waistLine(a, lo, hi), why: `At your plan's pace, about ${perWeek(weekly)} kg a week`, date: null, target: null }
  }

  // Pick: the amount first, from the waist (the fat above half the height), then when it's done
  if (room < 1) {
    return { lead: "You're already at a healthy weight", big: `${kgText(a.weight)} kg`, sub: 'Lose fat and build muscle may suit you better', why: '', date: twelve, target: null }
  }
  const over = a.waistKnown === false ? null : a.waist - a.height / 2
  const want = over === null ? a.weight * 0.075 : over <= 0 ? a.weight * 0.05 : over * 1.2
  const amount = Math.max(1, Math.min(Math.round(want), Math.floor(room)))
  const weekly = weeklyOf(a)
  if (weekly <= 0) return holds('This plan keeps you at about')
  const finishAt = (w: number) => addDays(today, Math.ceil((amount / w) * 7))
  const date = finishAt(weekly)
  const inches = a.waistUnit === 'in'
  const sub = over !== null && over > 0 ? `and ${Math.round(inches ? over / 2.54 : over)} ${inches ? 'in' : 'cm'} off your waist` : ''
  const start = a.startKg ?? a.weight
  const out: Finish = {
    lead: `By ${whenText(date, today, false)}, you can lose`,
    big: `${amount} kg`,
    sub,
    why: a.planSource === 'make'
      ? `At ${PACE_WORDS[a.pace ?? 'steady']}, about ${perWeek(weekly)} kg a week`
      : `At your plan's pace, about ${perWeek(weekly)} kg a week`,
    date,
    target: Math.round((start - amount) * 10) / 10,
  }
  if (a.planSource === 'make') {
    out.paces = PACES.map(([pace, name]) => ({ pace, name, when: capFirst(whenText(finishAt(weeklyOf(a, pace)), today, false)) }))
  }
  return out
}

const capFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** His answers with the promise saved, so the rest of the app keeps working:
    pick mode saves the finish date (byDate) and the goal weight; Stay fit gets a review date 12 weeks out.
    A fixed date is his, and is never changed here. */
export function withFinish(a: Answers, today: string): Answers {
  if (a.goal === 'steady' || a.goal === 'better') return { ...a, byDate: addDays(today, PICK_WEEKS * 7) }
  if (dateModeOf(a) !== 'pick') return a
  const f = finishOf(a, today)
  if (!f) return a
  const next: Answers = { ...a, byDate: f.date ?? addDays(today, PICK_WEEKS * 7) }
  if (a.goal === 'lose') {
    if (f.target !== null) next.target = f.target
    else delete next.target
  }
  return next
}
