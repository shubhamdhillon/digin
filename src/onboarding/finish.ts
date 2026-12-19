/*
  The honest promise at the end of setup. Two kinds of people:
  - a real date (dateMode 'fixed'): the date is fixed, and this says how much can change by then;
  - "pick one for me" ('pick'): the amount is fixed, proposed here, and this works out when.
  Plain maths from the calories the plan really sets. Every number on the finish and pace screens comes from here.
*/
import { burnOf } from './plan'
import { lowestHealthy, type Answers, type Pace } from './answers'
import { madeAnswers, makeTargets, paceCalories, pacedGoal, pacesFor } from '../lib/makePlan'
import { addDays, dateOf, daysBetween } from '../today/log'

/** Weeks the app picks for gaining or recomposing, and the review date for Stay fit */
export const PICK_WEEKS = 12
const KCAL_PER_KG = 7700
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

/** The finish as it's worded now: to the day ("14 March") when it's a real date, his own or the 12 weeks the app sets
    for building muscle; by part of the month ("mid March") when it's a forecast (losing fat, the app picking) */
export function finishText(a: Answers, today: string): string | null {
  if (!a.byDate) return null
  return whenText(a.byDate, today, dateModeOf(a) !== 'pick' || a.goal !== 'lose')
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

/** Kilos a week in words, to 0.1, never under 0.1 */
const perWeek = (n: number) => Math.max(0.1, Math.round(n * 10) / 10).toFixed(1)
const PACE_WORDS: Record<Pace, string> = { easy: 'an easy pace', steady: 'a steady pace', hard: 'a hard pace' }
const PACE_NAME: Record<Pace, string> = { easy: 'Easy', steady: 'Steady', hard: 'Hard' }
const capFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Two ends in words, written with "to", never a dash: "3 to 5 kg"; "up to 2 kg" when the low end is 0; "about 3 kg"
    when they meet. Null when even the high end is 0. */
export function endsText(lo: number, hi: number, unit: string): string | null {
  if (hi <= 0) return null
  if (lo <= 0) return `up to ${hi} ${unit}`
  if (lo === hi) return `about ${lo} ${unit}`
  return `${lo} to ${hi} ${unit}`
}

/** A guess as a range that never starts at 0: ×0.8 to ×1.2, each end to the nearest whole number.
    "5 to 7 kg"; "up to 2 kg"; "about 3 kg"; "under 1 kg" when both ends are 0. */
export function rangeText(n: number, unit: string): string {
  return endsText(Math.round(n * 0.8), Math.round(n * 1.2), unit) ?? `under 1 ${unit}`
}

/** Waist lost for this many kilos: 0.7 to 1.0 cm a kilo, in his unit. Left out when unknown or under 1. */
function waistLine(a: Answers, kg: number): string {
  const w = waistEnds(a, kg)
  const ends = w && endsText(w.lo, w.hi, w.unit)
  return ends ? `and ${ends} off your waist` : ''
}

/** The waist range for this many kilos, in his unit, whole numbers (Journey's How far takes what's left of it).
    Null without a tape. */
export function waistEnds(a: Answers, kg: number): { lo: number; hi: number; unit: 'cm' | 'in' } | null {
  if (a.waistKnown === false) return null
  const inches = a.waistUnit === 'in'
  const per = inches ? 1 / 2.54 : 1
  // The same ×0.8 to ×1.2 guess on the kilos, then 0.7 to 1.0 cm a kilo: the middle of that, as one range
  return { lo: Math.round(kg * 0.8 * 0.7 * per), hi: Math.round(kg * 1.2 * 1.0 * per), unit: inches ? 'in' : 'cm' }
}

/** The day's calories the plan really sets: a made plan's own number (what it was made with, or what he set on the
    plan check), an uploaded plan's number. pace: what that pace would set, for the pace step, before the plan is made. */
export function planCaloriesOf(a: Answers, pace?: Pace): number {
  if (pace) return paceCalories(a, pace)
  return a.myCalories ?? makeTargets(a).calories
}

/** Kilos a week those calories move him in his goal's direction: lost for losing fat (and for both), gained for building
    muscle. From the calories and his burn, capped at 1% of his weight a week for losing fat and 0.5% otherwise.
    0 or less: the plan doesn't move him that way. */
export function weeklyRate(a: Answers, calories: number): number {
  const burn = burnOf(a.planSource === 'make' ? madeAnswers(a) : a)
  const kg = ((a.goal === 'muscle' ? calories - burn : burn - calories) * 7) / KCAL_PER_KG
  return Math.min(kg, a.weight * (a.goal === 'lose' ? 0.01 : 0.005))
}

export interface PaceOption { pace: Pace; calories: number; rate: number }

/** The pace step's options on a plan the app makes, slowest first. Each from the calories it really sets, after the floor.
    Two that come out the same keep only the slower. Empty when the goal has no pace (Stay fit, no-cut health answers). */
export function paceOptions(a: Answers): PaceOption[] {
  if (a.planSource !== 'make' || !pacedGoal(a)) return []
  const out: PaceOption[] = []
  for (const pace of pacesFor(a)) {
    const calories = paceCalories(a, pace)
    if (!out.some(o => o.calories === calories)) out.push({ pace, calories, rate: weeklyRate(a, calories) })
  }
  return out
}

/** The option his pace lands on: a pace hidden as a duplicate shows as the slower one that sets the same calories */
export function pickedPace(a: Answers): Pace {
  const want = a.pace && pacesFor(a).includes(a.pace) ? a.pace : 'steady'
  const calories = paceCalories(a, want)
  return paceOptions(a).find(o => o.calories === calories)?.pace ?? want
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
}

/** What can change, and by when. Null for Stay fit, which has nothing to promise.
    pace: the promise at that pace, for the pace step's tiles and lines; otherwise the plan as it is. */
export function finishOf(a: Answers, today: string, pace?: Pace): Finish | null {
  if (!a.goal || a.goal === 'steady' || a.goal === 'better') return null
  const fixed = dateModeOf(a) === 'fixed' && !!a.byDate
  // Building muscle (or both) with the app picking: 12 weeks from today until that end date is saved, then the saved one,
  // so a later change (a new pace) keeps the same end. Losing fat with the app picking works its date out (a forecast).
  const twelve = a.goal !== 'lose' && !fixed && a.byDate ? a.byDate : addDays(today, PICK_WEEKS * 7)
  const weeks = Math.max(0, daysBetween(today, fixed ? a.byDate! : twelve)) / 7
  // A real date, to the day: his own, or exactly 12 weeks from today when the app picks for building muscle
  const byWhen = `By ${whenText(fixed ? a.byDate! : twelve, today, true)}`
  const rate = weeklyRate(a, planCaloriesOf(a, pace))
  // One rule for every goal: the pace he picked on a plan the app makes, with the app picking the date; otherwise the plan's own
  const why = a.planSource === 'make' && !fixed
    ? `At ${PACE_WORDS[pace ?? pickedPace(a)]}, about ${perWeek(rate)} kg a week`
    : `At your plan's pace, about ${perWeek(rate)} kg a week`
  const holds = (line: string): Finish => ({ lead: line, big: `${kgText(a.weight)} kg`, sub: '', why: '', date: fixed ? null : twelve, target: null })
  const stays = () => holds(fixed ? `${byWhen}, you'll stay at about` : 'This plan keeps you at about')

  // Losing fat and building muscle, or building muscle: the rate for the weeks there are
  if (a.goal === 'muscle' || a.goal === 'recomp') {
    if (rate <= 0) return stays()
    const kg = weeks * rate
    return {
      lead: `${byWhen}, you can ${a.goal === 'muscle' ? 'gain' : 'lose'}`,
      big: rangeText(kg, 'kg'),
      sub: a.goal === 'recomp' ? waistLine(a, kg) : '',
      why,
      date: fixed ? null : twelve, target: null,
    }
  }

  // Losing fat. Never below a healthy weight for his height (BMI 18.5).
  const room = a.weight - lowestHealthy(a.height)

  if (fixed) {
    if (rate <= 0) return stays()
    const kg = Math.min(weeks * rate, Math.max(0, room))
    return { lead: `${byWhen}, you can lose`, big: rangeText(kg, 'kg'), sub: waistLine(a, kg), why, date: null, target: null }
  }

  // Pick: the amount first, from the waist (the fat above half the height), then when it's done
  if (room < 1) {
    return { lead: "You're already at a healthy weight", big: `${kgText(a.weight)} kg`, sub: 'Lose fat and build muscle may suit you better', why: '', date: twelve, target: null }
  }
  if (rate <= 0) return stays()
  const over = a.waistKnown === false ? null : a.waist - a.height / 2
  const want = over === null ? a.weight * 0.075 : over <= 0 ? a.weight * 0.05 : over * 1.2
  const amount = Math.max(1, Math.min(Math.round(want), Math.floor(room)))
  const date = addDays(today, Math.ceil((amount / rate) * 7))
  const inches = a.waistUnit === 'in'
  const sub = over !== null && over > 0 ? `and ${Math.round(inches ? over / 2.54 : over)} ${inches ? 'in' : 'cm'} off your waist` : ''
  const start = a.startKg ?? a.weight
  return {
    lead: `By ${whenText(date, today, false)}, you can lose`,
    big: `${amount} kg`,
    sub, why, date,
    target: Math.round((start - amount) * 10) / 10,
  }
}

/** The pace step's tiles: each pace's name over what it changes. Losing fat with the app picking: the finish date
    (the amount is locked). Everyone else: the kilos by their date (the date is locked). */
const MONTH_WORD = new RegExp(`\\b(${MONTHS.join('|')})\\b`)
const shortMonth = (s: string) => s.replace(MONTH_WORD, m => m.slice(0, 3))

export interface PaceTile { pace: Pace; name: string; text: string; short: string }
export function paceTiles(a: Answers, today: string): PaceTile[] {
  const byDate = a.goal === 'lose' && dateModeOf(a) !== 'fixed'
  return paceOptions(a).map(o => {
    const f = finishOf(a, today, o.pace)!
    const text = byDate && f.date ? capFirst(whenText(f.date, today, false)) : f.big
    // A month name cut to three letters ("Late Feb"), for a tile too narrow for the whole one
    return { pace: o.pace, name: PACE_NAME[o.pace], text, short: byDate ? shortMonth(text) : text }
  })
}

/** The pace's name, as the You page's Pace row shows it */
export const paceName = (pace: Pace) => PACE_NAME[pace]

/** His answers with the promise saved, so the rest of the app keeps working:
    pick mode saves the finish date (byDate) and the goal weight; Stay fit gets a review date 12 weeks out.
    A fixed date is his, and is never changed here. */
export function withFinish(a: Answers, today: string): Answers {
  if (a.goal === 'steady' || a.goal === 'better') return { ...a, byDate: addDays(today, PICK_WEEKS * 7) }
  if (dateModeOf(a) !== 'pick') return a
  const f = finishOf(a, today)
  if (!f) return a
  // Building muscle gets a fresh 12 weeks from today; losing fat, the date it works out
  const next: Answers = { ...a, byDate: a.goal === 'lose' && f.date ? f.date : addDays(today, PICK_WEEKS * 7) }
  if (a.goal === 'lose') {
    if (f.target !== null) next.target = f.target
    else delete next.target
  }
  return next
}
