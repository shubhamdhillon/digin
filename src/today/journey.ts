/*
  Journey: three questions, one card each. How it's going · Where it slips · How far.
  The body judges, the logs explain. The verdict and the date come only from measured things (the weekly weight trend
  and the tape checks); the day logs never move them.

  - Lose fat (with a goal weight): the weight trend, against the planned finish.
  - Lose fat and build muscle: the tape. The waist against the base check, with weight held and the lifts.
  - Build muscle: the weight trend going up, with the waist held.
  - Stay fit, Eat better (and losing fat with no goal weight): weeks kept.
  Eating well under the plan on most days turns a good verdict into Look closer, whatever the goal.
  All the wording is here. JourneyView only lays it out.
*/
import type { Answers } from '../onboarding/answers'
import { dateModeOf, endsText, planCaloriesOf, waistEnds, weeklyRate, whenText } from '../onboarding/finish'
import { GAIN_RATE } from '../lib/makePlan'
import { addDays, daysBetween, mondayOf, type Journal, type TapeCheck } from './log'
import { evalDay, evalWeek, finishShown, fmtDate, plannedOf, weekIndex, type Ctx, type DayEval } from './score'
import { baseFor, startDue, changeLimit, changeWord, checkOrder, liftMove, liftsMove, nextCheck, openCheck, sameLifts, shown, weekOf, type LiftMove, type Unit } from './tape'
import { trendOf, weightVerdict, type Trend } from './weight'

/* ---------- Days ---------- */

/** The window: the 42 closed days before today, or since the start if fewer */
export const WINDOW_DAYS = 42

/** The closed days from the start (or the window's first day) to yesterday, oldest first */
export function closedDays(ctx: Ctx, days = WINDOW_DAYS): DayEval[] {
  const from = [ctx.j.start, addDays(ctx.today, -days)].sort().pop()!
  const out: DayEval[] = []
  for (let k = from; k < ctx.today; k = addDays(k, 1)) out.push(evalDay(ctx, k))
  return out
}
/** A closed day with anything logged */
export const filledIn = (e: DayEval) => e.state === 'full' || e.state === 'part' || e.state === 'off'
/** Kept: the day mark is full and every planned meal was answered. A full mark that rests on meals he never answered
    (counted as planned for the mark) isn't kept here: an unanswered meal is unknown. */
export const keptDay = (e: DayEval) => e.state === 'full' && e.unanswered.length === 0

/* ---------- Words ---------- */

const kg1 = (n: number) => String(Math.round(Math.abs(n) * 10) / 10)
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** A finish date in words: the exact day for his own date, "mid March" when the app picked */
const phrase = (a: Answers, key: string, today: string) => whenText(key, today, dateModeOf(a) === 'fixed')
const weeksWord = (n: number) => `${n} ${n === 1 ? 'week' : 'weeks'}`
const unitOf = (a: Answers): Unit => (a.waistUnit === 'cm' ? 'cm' : 'in')

/* ---------- Card 1: How it's going ---------- */

/** The dot before the title: the purple for on track or ahead, the late colour for anything slipping, none otherwise */
export type Dot = 'on' | 'late' | null

export interface Verdict {
  title: string
  line: string
  /** "Since then: 3 of 8 days kept." under a tape verdict */
  line2?: string
  dot: Dot
  /** Where it came from: a tape check's waist day, shown in the card's label */
  check?: string
}

const v = (title: string, line: string, dot: Dot, check?: string): Verdict => ({ title, line, dot, check })

export function howItsGoing(ctx: Ctx): Verdict {
  const a = ctx.a
  let out: Verdict
  if (a.goal === 'lose' && a.target !== undefined) out = loseVerdict(ctx)
  else if (a.goal === 'recomp') out = recompVerdict(ctx)
  else if (a.goal === 'muscle') out = muscleVerdict(ctx)
  else return weeksVerdict(ctx)
  out = tooLittle(ctx, out)
  if (out.check) {
    const since = closedDays(ctx, 9999).filter(e => e.key > out.check! && filledIn(e))
    const kept = since.filter(keptDay).length
    if (since.length && kept * 2 <= since.length) out.line2 = `Since then: ${kept} of ${since.length} days kept.`
  }
  return out
}

/** Eating well under the plan on 8 or more of the last 14 filled-in days turns a good or too-early verdict into Look closer */
/** A verdict with no result yet, shown smaller */
export const noResult = (v: Verdict) => ['Too early to tell', "Can't tell yet", "Can't judge yet"].includes(v.title)

/** The card's label: "How it's going", and "· 9 Feb check" when the verdict comes from a tape check */
export const goingLabel = (v: Verdict) => (v.check ? `How it's going · ${short(v.check)} check` : "How it's going")

function tooLittle(ctx: Ctx, out: Verdict): Verdict {
  if (!['On track', 'Early sign', 'Too early to tell'].includes(out.title)) return out
  const days = closedDays(ctx, 9999).filter(filledIn).slice(-14)
  const k = days.filter(e => e.tooLittle).length
  if (k < 8) return out
  return v('Look closer', `Under your plan ${k} of the last ${days.length} days. Eat the plan, all of it.`, 'late')
}

/** Losing fat: the weekly weight trend */
function loseVerdict(ctx: Ctx): Verdict {
  const { a, j, today } = ctx
  const t = trendOf(j, a.weighIn ?? 'mon')
  const week = weekIndex(ctx, mondayOf(today))
  if (week < 4 || t.weeks.length < 3 || t.now === null) return v('Too early to tell', 'First real check is week 4.', null)
  const newest = Object.keys(j.weights ?? {}).filter(k => k <= today).sort().pop()!
  const gap = daysBetween(newest, today)
  if (gap > 14) return v("Can't tell yet", `No weigh-in for ${gap} days.`, null)
  const start = a.startKg ?? t.weeks[0].kg
  const target = a.target!
  const planned = plannedOf(ctx)
  if (t.now <= target) {
    const reached = Object.keys(j.weights!).sort().find(k => j.weights![k].kg <= target) ?? newest
    return v('You did it', `${kg1(start - t.now)} kg off. ${fmtDate(j.start)} to ${fmtDate(reached)}.`, null)
  }
  if (t.rate > 0.01 * t.now) return v('Too fast', `${kg1(t.rate)} kg a week. Faster than this and muscle goes with it.`, 'late')
  const verdict = weightVerdict(a, t, week)
  if (today > planned) {
    const pace = verdict.kind === 'date' ? ` At this pace, ${phrase(a, verdict.finish, today)}.` : ''
    return v('Past the date', `${kg1(start - t.now)} of ${kg1(start - target)} kg by ${phrase(a, planned, today)}.${pace}`, 'late')
  }
  if (verdict.kind === 'flat') {
    const recent = closedDays(ctx, 21).filter(filledIn)
    const clean = recent.length > 0 && recent.filter(keptDay).length >= 0.8 * recent.length
    return v('Off track', clean ? "Your days look clean, but the scale hasn't moved. Something isn't getting written down." : "The scale hasn't moved in 3 weeks.", 'late')
  }
  if (verdict.kind !== 'date') return v('Too early to tell', 'First real check is week 4.', null)
  const late = daysBetween(planned, verdict.finish)
  const finish = phrase(a, verdict.finish, today), plan = phrase(a, planned, today)
  if (late <= -7) return v('Ahead', `${cap(finish)} looks early. Planned ${plan}.`, 'on')
  if (late <= 7) return v('On track', `Down ${kg1(start - t.now)} kg in ${weeksWord(week)}.`, 'on')
  if (late <= 28) return v('Drifting', `${cap(plan)} has become ${finish}.`, 'late')
  return v('Off track', `${cap(finish)} at this pace. Planned ${plan}.`, 'late')
}

type Way = 'down' | 'up' | 'same'

/** The latest check after the start with a waist, and its change against the base */
interface WaistSeen { key: string; day: string; week: number; way: Way; amount: string; base: string }

function waistSeen(a: Answers, j: Journal, key: string, c: TapeCheck): WaistSeen | null {
  const base = baseFor(j, key, 'waist')?.check.waist
  if (!base || !c.waist) return null
  const unit = unitOf(a)
  const w = changeWord(base.value, c.waist.value, unit, changeLimit('waist', unit, !!(base.late || c.waist.late)))
  const d = shown(c.waist.value, unit) - shown(base.value, unit)
  return {
    key, day: c.waist.day, week: key === 'start' ? 1 : weekOf(j, key),
    way: w.same ? 'same' : d < 0 ? 'down' : 'up', amount: `${Math.round(Math.abs(d) * 100) / 100} ${unit}`, base: base.day,
  }
}

/** Every check after the start with a waist, oldest first, each against its base */
function waistChecks(a: Answers, j: Journal): WaistSeen[] {
  return checkOrder(Object.keys(j.checks ?? {})).filter(k => k !== 'start')
    .map(k => waistSeen(a, j, k, j.checks![k])).filter((x): x is WaistSeen => !!x)
}

/** Weight against the start: held within 1 kg, down or up beyond it; unknown without 3 weekly weights */
function weightWay(a: Answers, t: Trend): { way: Way; kg: number } | null {
  if (t.weeks.length < 3 || t.now === null) return null
  const d = t.now - (a.startKg ?? t.weeks[0].kg)
  return { way: Math.abs(d) <= 1.0 + 1e-9 ? 'same' : d < 0 ? 'down' : 'up', kg: Math.abs(d) }
}

/** The lifts at a check against the base, when they can be compared */
function liftsAt(j: Journal, key: string): LiftMove | null {
  const now = j.checks?.[key]?.lifts
  const base = baseFor(j, key, 'lifts')?.check.lifts
  if (!now || !base || !sameLifts(base.sets, now.sets) || j.tape?.lifts?.none) return null
  return liftsMove(now.sets.map(s => liftMove(base.sets.find(b => b.name.trim().toLowerCase() === s.name.trim().toLowerCase())!, s)))
}

const nextWeek = (j: Journal, today: string) => nextCheck(j, today)?.week ?? 0

/** Losing fat and building muscle: the tape */
function recompVerdict(ctx: Ctx): Verdict {
  const { a, j, today } = ctx
  if (a.waistKnown === false) return v("Can't judge yet", 'A tape is what settles this one.', null)
  if (!j.checks?.start?.waist) return v('Too early to tell', 'Your start check comes first.', null)
  const seen = waistChecks(a, j)
  if (!seen.length) {
    const open = openCheck(a, j, today)
    if (open && open.key !== 'start') return v("Can't tell yet", `The week ${open.week} tape check is due.`, null)
    return v('Too early to tell', `First tape check is week ${nextWeek(j, today)}.`, null)
  }
  const open = openCheck(a, j, today)
  if (open && open.key !== 'start' && open.missing.includes('waist') && !seen.some(s => s.key === open.key)) {
    return v("Can't tell yet", `The week ${open.week} tape check is due.`, null)
  }
  const last = seen[seen.length - 1]
  const prev = seen[seen.length - 2]
  const full = last.week >= 8 || (!!prev && prev.way === last.way)
  const x = last.amount
  if (!full) {
    if (last.way === 'same') return v('Too early to tell', 'Waist about the same so far.', null, last.day)
    return v('Early sign', `Waist ${x} ${last.way}. Week ${nextWeek(j, today)} confirms.`, last.way === 'down' ? 'on' : 'late', last.day)
  }
  const wt = weightWay(a, trendOf(j, a.weighIn ?? 'mon'))
  const lifts = liftsAt(j, last.key)
  const y = wt ? `${kg1(wt.kg)} kg` : ''
  const at = last.day
  if (last.way === 'up') return v('Off track', `Waist ${x} up since ${fmtDate(last.base)}.`, 'late', at)
  if (last.way === 'down') {
    if (wt?.way === 'down') return v('Look closer', `Waist ${x} down and weight ${y} down. More than fat is going. Eat the plan.`, 'late', at)
    if (lifts === 'down') return v('Look closer', `Waist ${x} down, but lifts are down too. Eat the plan, all of it.`, 'late', at)
    if (wt?.way === 'same') return v('On track', `Waist ${x} down. Weight held. This is what it should look like.`, 'on', at)
    return v('On track', `Waist ${x} down.`, 'on', at)
  }
  // The waist about the same
  if (wt?.way === 'down') return v('Look closer', `Weight ${y} down, waist the same. That isn't fat going.`, 'late', at)
  if (wt?.way === 'up' && lifts === 'up') return v('Could be muscle', `Weight up ${y}, waist the same, lifts up. Week ${nextWeek(j, today)} will say.`, null, at)
  if (last.week < 8) return v('Too early to tell', 'Waist about the same so far.', null, at)
  return v('Drifting', `Waist about the same at week ${last.week}.`, 'late', at)
}

/** Building muscle: weight going up at the plan's rate, with the waist held */
function muscleVerdict(ctx: Ctx): Verdict {
  const { a, j, today } = ctx
  const t = trendOf(j, a.weighIn ?? 'mon')
  const week = weekIndex(ctx, mondayOf(today))
  if (week < 4 || t.weeks.length < 3 || t.now === null) return v('Too early to tell', 'First real check is week 4.', null)
  const seen = a.waistKnown === false ? [] : waistChecks(a, j)
  const last = seen[seen.length - 1]
  if (last?.way === 'up') return v('Look closer', `Waist ${last.amount} up. Gaining faster than muscle can.`, 'late', last.day)
  const start = a.startKg ?? t.weeks[0].kg
  const gained = Math.round((t.now - start) * 10) / 10
  const expected = plannedGain(a, start, daysBetween(j.start, today) / 7)
  const waist = last?.way === 'same' ? ' Waist the same.' : ''
  if (gained < 0) return v('Off track', `Weight ${kg1(gained)} kg down. Muscle needs the food.`, 'late')
  if (gained >= expected / 2) return v('On track', `Up ${kg1(gained)} kg since ${fmtDate(j.start)}.${waist}`, 'on')
  if (week < 8) return v('Too early to tell', `Up ${kg1(gained)} kg so far.`, null)
  return v('Drifting', `Up ${kg1(gained)} kg in ${weeksWord(week)}. The plan expected ${kg1(expected)} kg.`, 'late')
}

/** The plan's gain by now: the start weight × his pace's rate (% a week; steady with none saved) × the weeks */
export function plannedGain(a: Answers, start: number, weeks: number): number {
  return start * (GAIN_RATE[a.pace === 'easy' ? 'easy' : 'steady'] / 100) * weeks
}

/** Weeks kept: a closed week with 5 or more filled-in days and enough good days. The last 6 closed weeks. */
export function keptWeeks(ctx: Ctx): { closed: number; counted: number; kept: number } {
  const { j, today } = ctx
  const weeks: string[] = []
  for (let m = mondayOf(j.start); addDays(m, 6) < today; m = addDays(m, 7)) weeks.push(m)
  let counted = 0, kept = 0
  const recent = weeks.slice(-6)
  for (const m of recent) {
    const w = evalWeek(ctx, m)
    const filled = w.days.filter(d => d.key >= j.start && filledIn(d)).length
    if (filled < 5) continue
    counted++
    if (w.good >= w.target) kept++
  }
  return { closed: recent.length, counted, kept }
}

function weeksVerdict(ctx: Ctx): Verdict {
  const w = keptWeeks(ctx)
  if (w.closed < 2) return v('Too early to tell', 'Two full weeks first.', null)
  if (w.closed - w.counted > w.closed / 2) return v("Can't tell yet", 'Too many blank days to read this fairly.', null)
  const line = `${w.kept} of ${w.counted} weeks kept.`
  return w.kept >= 0.75 * w.counted ? v('Holding', line, 'on') : v('Slipping', line, 'late')
}

/** His newest weigh-in, for Journey's Log weight row: "84.0 kg · 14 Dec", or "None yet" */
export function newestWeight(j: Journal, today: string): string {
  const key = Object.keys(j.weights ?? {}).filter(k => k <= today).sort().pop()
  return key ? `${j.weights![key].kg.toFixed(1)} kg · ${short(key)}` : 'None yet'
}

/* ---------- Card 3: How far ---------- */

export interface HowFar {
  big: string
  small: string
  /** Weeks in all, and this week's number, for the bar */
  total: number
  week: number
  /** Under the bar on the right ("Early April", "Tape 9 Feb") */
  right: string
}

const short = (key: string) => {
  const d = new Date(`${key}T12:00:00`)
  return `${d.getDate()} ${d.toLocaleDateString('en-GB', { month: 'short' })}`
}

/** "Tape due" while a check is open; otherwise when the next one is: the start check's day (the day after the start),
    or the next scheduled Monday */
function tapeLabel(ctx: Ctx): string {
  if (openCheck(ctx.a, ctx.j, ctx.today)) return 'Tape due'
  const startDone = !!ctx.j.checks?.start && Object.keys(ctx.j.checks.start).length > 0
  if (!startDone) return `Tape ${short(startDue(ctx.j))}`
  const n = nextCheck(ctx.j, ctx.today)
  return n ? `Tape ${short(n.key)}` : ''
}

export function howFar(ctx: Ctx): HowFar {
  const { a, j, today } = ctx
  const planned = plannedOf(ctx)
  const total = Math.max(1, Math.ceil((daysBetween(mondayOf(j.start), planned) + 1) / 7))
  const week = Math.max(1, weekIndex(ctx, mondayOf(today)))
  const plan = phrase(a, planned, today)
  const tape = a.waistKnown !== false && (a.goal === 'lose' || a.goal === 'recomp' || a.goal === 'muscle')
  const base = { total, week }
  if (week < 4) {
    const right = tape ? tapeLabel(ctx) : a.goal === 'steady' || a.goal === 'better' ? '' : 'First weigh-in counts'
    return { ...base, big: weeksWord(total), small: `to ${plan}`, right }
  }
  const t = trendOf(j, a.weighIn ?? 'mon')
  if (a.goal === 'lose' && a.target !== undefined) {
    const now = t.now ?? a.weight
    if (dateModeOf(a) === 'fixed' && a.byDate) {
      const judged = weightVerdict(a, t, week).kind === 'date'
      const rate = judged ? t.rate : weeklyRate(a, planCaloriesOf(a))
      const left = Math.max(0, daysBetween(today, a.byDate)) / 7
      const range = endsText(Math.round(rate * left * 0.8), Math.round(rate * left * 1.2), 'kg') ?? 'under 1 kg'
      return { ...base, big: whenText(a.byDate, today, true), small: `${range} by then`, right: '' }
    }
    const left = Math.max(0, Math.round((now - a.target) * 10) / 10)
    const shownDate = finishShown(ctx)
    const finish = phrase(a, shownDate, today)
    const right = finish === plan ? cap(plan) : `${cap(finish)}, was ${plan}`
    return { ...base, big: `${kg1(left)} kg`, small: 'to go', right }
  }
  if (a.goal === 'recomp') {
    // The plan's range from the start to its date; what's left is that minus the waist already down
    const kg = a.byDate ? weeklyRate(a, planCaloriesOf(a)) * Math.max(0, daysBetween(j.start, a.byDate)) / 7 : 0
    const ends = waistEnds(a, kg)
    if (!ends) return { ...base, big: weeksWord(Math.max(0, Math.ceil(daysBetween(today, planned) / 7))), small: `to ${plan}`, right: '' }
    const last = waistChecks(a, j).pop()
    const down = last ? Math.max(0, (last.way === 'down' ? 1 : -1) * Number(last.amount.split(' ')[0])) : 0
    const lo = Math.max(0, Math.round((ends.lo - down) * 100) / 100), hi = Math.max(0, Math.round((ends.hi - down) * 100) / 100)
    if (last && hi <= 0) return { ...base, big: 'About there', small: `at the ${fmtDate(last.day)} check`, right: tapeLabel(ctx) }
    return { ...base, big: endsText(lo, hi, ends.unit) ?? `under 1 ${ends.unit}`, small: `by ${plan}`, right: tapeLabel(ctx) }
  }
  if (a.goal === 'muscle') {
    const start = a.startKg ?? t.weeks[0]?.kg ?? a.weight
    const gained = t.now === null ? 0 : t.now - start
    const left = Math.max(0, plannedGain(a, start, daysBetween(j.start, planned) / 7) - gained)
    return { ...base, big: `${kg1(left)} kg`, small: 'to gain', right: cap(plan) }
  }
  return { ...base, big: weeksWord(Math.max(0, Math.ceil(daysBetween(today, planned) / 7))), small: `to ${plan}`, right: '' }
}
