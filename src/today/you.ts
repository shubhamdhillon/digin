/*
  The You page: his plan's numbers, his setup answers as rows, and what a change to one of them does.
  Everything here is worked out from the answers alone, so it can be tested without a screen.
*/
import { buildPlan, burnOf, fmtLitres, noCutOf } from '../onboarding/plan'
import { lowestHealthy, type Answers, type Goal, type Pace, type Steps, type Workday } from '../onboarding/answers'
import { madeAnswers, madeFor, makeTargets, pacesFor } from '../lib/makePlan'
import type { ReadPlanResult } from '../lib/readPlan'
import { dayPlan, fmtTime, workoutWeek, WEEKDAYS, DAY_NAME, type Weekday } from './plan'
import { addDays, todayKey, weekdayOf, type Journal } from './log'
import { dateModeOf, finishOf, paceName, paceOptions, pickedPace, whenText } from '../onboarding/finish'

/** The app's version, "0.12", from package.json */
export const VERSION = __VERSION__.split('.').slice(0, 2).join('.')

const capFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const fmt = (n: number) => Math.round(n).toLocaleString('en-IN')
const round = (n: number, to: number) => Math.round(n / to) * to
/** "82" or "82.4": kilos to one decimal, no trailing ".0" */
export const kgText = (n: number) => String(Math.round(n * 10) / 10)
/** "14 March" */
export const dayText = (key: string) => new Date(`${key}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })

/* ---------- The plan's numbers ---------- */

export interface PlanNumbers { burn: number; calories: number; protein: number; waterMl: number; workouts: number }

export function planNumbers(a: Answers): PlanNumbers {
  const p = buildPlan(a)
  return {
    burn: Math.round(burnOf(a) / 10) * 10,   // the number setup shows and the day maths uses
    calories: Math.round(p.calories), protein: p.protein, waterMl: p.waterMl, workouts: Object.keys(workoutWeek(a)).length,
  }
}

const made = (a: Answers) => a.planSource === 'make'
const uploaded = (a: Answers) => a.planSource === 'upload'

/** A made plan's calories that he set himself (setup's plan check, or the stepper), not the ones worked out */
export const ownCalories = (a: Answers) => made(a) && a.myCalories !== makeTargets(a).calories

/** His answers after a change. A made plan's numbers follow the answers they're worked out from,
    unless he set them himself. Its meals stay as they were made. An uploaded plan's numbers never move. */
export function applyAnswers(a: Answers, patch: Partial<Answers>): Answers {
  const next: Answers = { ...a, ...patch }
  // A new goal that doesn't offer his pace (Hard, for building muscle) runs at Steady
  if ('goal' in patch && next.pace && !pacesFor(next).includes(next.pace)) next.pace = 'steady'
  if (!made(a)) return next
  const was = makeTargets(a), now = makeTargets(next)
  if (a.myCalories === was.calories) next.myCalories = now.calories
  if (a.myProtein === was.protein) next.myProtein = now.protein
  return next
}

/** Kilos left to the goal weight: "9 kg to go" losing, "4 kg to gain" building. Null with no goal, or when he's there. */
export function kgLeft(goal: Goal | undefined, target: number | undefined, nowKg: number): string | null {
  if (target === undefined) return null
  const left = Math.round((goal === 'muscle' ? target - nowKg : nowKg - target) * 10) / 10
  if (goal !== 'lose' && goal !== 'muscle') return null
  if (left <= 0) return null
  return `${kgText(left)} kg ${goal === 'muscle' ? 'to gain' : 'to go'}`
}

/* ---------- What a save moves ---------- */

export type PlanKey = 'burn' | 'calories' | 'protein' | 'workouts' | 'waterMl'
export interface Move { key: PlanKey; label: string; from: string; to: string }
export interface Effect { label: string; value: string }

const SHOW: Record<PlanKey, { label: string; text: (n: number) => string }> = {
  burn: { label: 'What you burn', text: n => `${fmt(n)} cal` },
  calories: { label: 'Daily calories', text: n => fmt(n) },
  protein: { label: 'Protein', text: n => `${n} g` },
  workouts: { label: 'Workouts', text: n => `${n} a week` },
  waterMl: { label: 'Water', text: n => `${fmtLitres(n)} L` },
}

/** The numbers a change moves, old → new: what he burns first (the others follow from it), then the plan's */
export function planMoves(a: Answers, b: Answers): Move[] {
  const p0 = planNumbers(a), p1 = planNumbers(b)
  return (['burn', 'calories', 'protein', 'workouts', 'waterMl'] as PlanKey[])
    .filter(k => p0[k] !== p1[k])
    .map(k => ({ key: k, label: SHOW[k].label, from: SHOW[k].text(p0[k]), to: SHOW[k].text(p1[k]) }))
}

/** The confirm sheet's rows: each number that moves, the meals on a made plan, and the finish date (unless that's what changed) */
export function confirmRows(a: Answers, b: Answers, today = todayKey()): Effect[] {
  const rows: Effect[] = planMoves(a, b).map(m => ({ label: m.label, value: `${m.from} → ${m.to}` }))
  if (made(a)) {
    // Made again when the new calories don't fit them; "Stay" only ever when they do. (Calories that didn't move with
    // meals already off from before: nothing is made again, and nothing is said.)
    if (remakeNeeded(a, b, today)) rows.push({ label: 'Meals', value: `Made again to fit ${fmt(caloriesOf(b))} cal` })
    else if (mealsFit(b, today)) rows.push({ label: 'Meals', value: 'Stay as they are (they still fit)' })
  }
  if (b.byDate && a.byDate === b.byDate) rows.push({ label: 'Finish date', value: `Stays ${dayText(b.byDate)}` })
  return rows
}

/** The confirm sheet's line: "Your weight changes to 82 kg. This is what moves from today." */
export function confirmLine(b: Answers, id: RowId): string {
  const label = ROWS[id].label
  const name = label.charAt(0).toLowerCase() + label.slice(1)
  return `Your ${name} ${/s$/.test(label) ? 'change' : 'changes'} to ${rowValue(b, id).text}. This is what moves from today.`
}

/** The toast after a save: the main number that moved (a plan number before what he burns), or that the plan stays */
export function savedToast(a: Answers, b: Answers): string {
  const moved = planMoves(a, b)
  const m = moved.find(x => x.key !== 'burn') ?? moved[0]
  if (!m) return uploaded(a) ? 'Saved. Your uploaded plan sets these numbers.' : 'Saved. Your plan stays the same.'
  const n = planNumbers(b)
  const main: Record<PlanKey, string> = {
    burn: `You burn about ${fmt(n.burn)} calories a day.`,
    calories: `${fmt(n.calories)} calories a day.`,
    protein: `${n.protein} g protein a day.`,
    workouts: `${n.workouts} ${n.workouts === 1 ? 'workout' : 'workouts'} a week.`,
    waterMl: `${fmtLitres(n.waterMl)} L of water a day.`,
  }
  return `Plan updated. ${main[m.key]}`
}

/* ---------- The rows ---------- */

export type RowId =
  | 'goal' | 'target' | 'pace' | 'date'
  | 'weight' | 'height' | 'age' | 'sex'
  | 'times' | 'work' | 'gym' | 'workday' | 'steps'
  | 'days' | 'place' | 'weighIn'

export interface RowDef { id: RowId; label: string; keys: (keyof Answers)[]; setup?: string }

export const ROWS: Record<RowId, RowDef> = {
  goal: { id: 'goal', label: 'Goal', keys: ['goal'], setup: 'goal' },
  target: { id: 'target', label: 'Goal weight', keys: ['target'] },
  pace: { id: 'pace', label: 'Pace', keys: ['pace'] },
  date: { id: 'date', label: 'Finish date', keys: ['byDate', 'dateMode'], setup: 'date' },
  weight: { id: 'weight', label: 'Weight', keys: ['weight'] },
  height: { id: 'height', label: 'Height', keys: ['height'] },
  age: { id: 'age', label: 'Age', keys: ['age'] },
  sex: { id: 'sex', label: 'Sex', keys: ['sex', 'health'], setup: 'sex' },
  times: { id: 'times', label: 'Wake and sleep', keys: ['wake', 'sleep'], setup: 'times' },
  work: { id: 'work', label: 'Work', keys: ['workStart', 'workEnd'], setup: 'work' },
  gym: { id: 'gym', label: 'Gym time', keys: ['gymTime'], setup: 'gym-time' },
  workday: { id: 'workday', label: 'Workday', keys: ['workday'], setup: 'workday' },
  steps: { id: 'steps', label: 'Walking', keys: ['steps'], setup: 'steps' },
  days: { id: 'days', label: 'Training days', keys: ['planDetail', 'myWorkoutDays'] },
  place: { id: 'place', label: 'Where you train', keys: ['workoutTypes', 'myWorkoutDays'], setup: 'make-place' },
  weighIn: { id: 'weighIn', label: 'Weigh-in day', keys: ['weighIn'] },
}

export const GROUPS: { title: string; rows: RowId[] }[] = [
  { title: 'Goal', rows: ['goal', 'target', 'pace', 'date'] },
  { title: 'About you', rows: ['weight', 'height', 'age', 'sex'] },
  { title: 'Your day', rows: ['times', 'work', 'gym', 'workday', 'steps'] },
  { title: 'Training and check-ins', rows: ['days', 'place', 'weighIn'] },
]

/** Whether a row's answer means anything for him */
export function applies(a: Answers, id: RowId): boolean {
  if (id === 'target') return a.goal === 'lose' || a.goal === 'muscle'
  if (id === 'date') return !!a.goal && a.goal !== 'steady' && a.goal !== 'better'
  if (id === 'pace') return (a.goal === 'lose' || a.goal === 'recomp' || a.goal === 'muscle') && !noCutOf(a)
  if (id === 'place') return made(a)
  return true
}

/** Only the answers a row is about: a setup question that also sets something else (sex nudges the weight) can't reach past it */
export function onlyKeys(id: RowId, patch: Partial<Answers>): Partial<Answers> {
  const out: Partial<Answers> = {}
  for (const k of ROWS[id].keys) if (k in patch) (out as Record<string, unknown>)[k] = patch[k]
  return out
}

const GOAL: Record<Goal, string> = { lose: 'Lose fat', recomp: 'Lose fat and build muscle', muscle: 'Build muscle', steady: 'Stay fit', better: 'Eat better' }
const WORKDAY: Record<Workday, string> = { sitting: 'Mostly sitting', mix: 'A mix', feet: 'On my feet' }
const STEPS: Record<Steps, string> = { low: 'Under 3,000 steps', some: '3,000 to 7,000 steps', good: '7,000 to 10,000 steps', lots: 'Over 10,000 steps' }
const feet = (cm: number) => { const i = Math.round(cm / 2.54); return `${Math.floor(i / 12)}′ ${i % 12}″` }

/** A row's value on the right. hint: shown in the hint colour ("Not set"). */
export function rowValue(a: Answers, id: RowId): { text: string; hint?: boolean } {
  switch (id) {
    case 'goal': return { text: a.goal ? GOAL[a.goal] : 'Not set', hint: !a.goal }
    case 'target': return a.target === undefined ? { text: 'Not set', hint: true } : { text: `${kgText(a.target)} kg` }
    // His own date to the day; one the app picked, as it was promised ("Mid March")
    case 'date': return a.byDate
      ? { text: a.dateMode === 'pick' && a.goal === 'lose' ? capFirst(whenText(a.byDate, todayKey(), false)) : dayText(a.byDate) }
      : { text: 'Not set', hint: true }
    case 'pace': return !made(a) ? { text: "Your plan's pace" }
      : olderPlan(a) ? { text: 'Not set', hint: true }
      : { text: paceName(pickedPace(a)) }
    case 'weight': return { text: `${kgText(a.weight)} kg` }
    case 'height': return { text: a.heightUnit === 'ft' ? feet(a.height) : `${a.height} cm` }
    case 'age': return { text: String(a.age) }
    case 'sex': return { text: a.sex === 'male' ? 'Male' : a.sex === 'female' ? 'Female' : 'Not said' }
    case 'times': return { text: `${fmtTime(a.wake)} to ${fmtTime(a.sleep)}` }
    case 'work': return { text: `${fmtTime(a.workStart)} to ${fmtTime(a.workEnd)}` }
    case 'gym': return { text: fmtTime(a.gymTime) }
    case 'workday': return { text: a.workday ? WORKDAY[a.workday] : 'Not set', hint: !a.workday }
    case 'steps': return { text: a.steps ? STEPS[a.steps] : 'Not set', hint: !a.steps }
    case 'days': return { text: `${planNumbers(a).workouts} a week` }
    case 'place': return { text: a.workoutTypes.includes('home') ? 'At home' : 'At a gym' }
    case 'weighIn': return { text: DAY_NAME[a.weighIn ?? 'mon'] }
  }
}

/* ---------- Training days and goal weight ---------- */

export const trainingDays = (a: Answers): Weekday[] => WEEKDAYS.filter(d => workoutWeek(a)[d])

/** The answers that make these his training days: the written week, with each day's own session kept */
export function withTrainingDays(a: Answers, days: Weekday[]): Partial<Answers> {
  const plan = a.planDetail ?? { meals: [], rules: [], workout: [] }
  const workout = WEEKDAYS.map(day => {
    const was = plan.workout.find(w => w.day === day)
    return { ...(was ?? { day }), rest: !days.includes(day) }
  })
  return { planDetail: { ...plan, workout }, myWorkoutDays: days.length }
}

/** The lowest goal weight he can pick: a healthy weight for his height when losing */
export const lowestTarget = (a: Answers) => (a.goal === 'lose' ? lowestHealthy(a.height) : 30)

/* ---------- Why a tile's number is what it is ---------- */

export type Tile = 'cal' | 'workouts' | 'water'

export function tileWhy(a: Answers, tile: Tile): { title: string; line: string; from: RowId[] } {
  const p = planNumbers(a)
  if (tile === 'cal') {
    const title = `${fmt(p.calories)} calories a day`
    if (uploaded(a)) return { title, line: 'From the plan you uploaded.', from: [] }
    if (!made(a) || ownCalories(a)) return { title, line: 'The number you set.', from: [] }
    // The answers makeTargets works from that move it most: the goal, then body weight, then the day's activity
    return { title, line: calorieReason(a), from: ['goal', 'weight', 'workday', 'steps'] }
  }
  if (tile === 'workouts') {
    const title = `${p.workouts} ${p.workouts === 1 ? 'workout' : 'workouts'} a week`
    if (uploaded(a)) return { title, line: 'From the plan you uploaded.', from: [] }
    return { title, line: 'From your training week.', from: made(a) ? ['days', 'place'] : ['days'] }
  }
  const title = `${fmtLitres(p.waterMl)} L of water a day`
  if (a.myWaterMl) return { title, line: 'From the plan you uploaded.', from: [] }
  return { title, line: 'About 35 ml for every kg you weigh. A little more on hot days and workout days.', from: ['weight'] }
}

function calorieReason(a: Answers): string {
  const at = madeAnswers(a)
  const keep = burnOf(at)
  const cut = round(keep - a.myCalories, 50)
  if ((a.goal === 'lose' || a.goal === 'recomp') && cut > 0) {
    return a.goal === 'lose'
      ? `About ${fmt(cut)} under what you burn, so you lose without feeling starved.`
      : `About ${fmt(cut)} under what you burn, so fat goes slowly while you build muscle.`
  }
  return buildPlan(at).lines.find(l => l.key === 'cal')?.reason ?? ''
}

/* ---------- Drift between the plan's weight and the weigh-ins ---------- */

export const DRIFT_KG = 2

/** Shown when the weigh-in trend is 2 kg or more away from the weight the plan uses. */
export function drift(planKg: number, trendKg: number | null): { title: string; line: string; kg: number } | null {
  if (trendKg === null) return null
  const now = Math.round(trendKg * 10) / 10
  const gap = Math.round((now - planKg) * 10) / 10
  if (Math.abs(gap) < DRIFT_KG) return null
  return {
    title: `You're ${kgText(Math.abs(gap))} kg ${gap < 0 ? 'lighter' : 'heavier'} than your plan`,
    line: `Plan uses ${kgText(planKg)} kg. Weigh-ins say ${kgText(now)}.`,
    kg: now,
  }
}

/* ---------- What hasn't reached the account yet ---------- */

/** What the account had at the last sync it confirmed: the newest change in it, and this phone's water counts per day */
export interface SyncMark { at: number; water: Record<string, number> }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

/** Walks the log: counts the outermost entries changed after `at` (an entry's own rows count with it), or finds the newest change */
function walk(v: unknown, at: number, out: { n: number; max: number }) {
  if (Array.isArray(v)) { for (const x of v) walk(x, at, out); return }
  if (!isObj(v)) return
  if (typeof v.t === 'number') {
    out.max = Math.max(out.max, v.t)
    if (v.t > at) { out.n++; return }
  }
  for (const [k, x] of Object.entries(v)) {
    if (k === 'waterBy' || k === 'waterMlBy') continue
    if ((k === 'removed' || k === 'gone') && isObj(x)) {
      for (const when of Object.values(x)) if (typeof when === 'number') { out.max = Math.max(out.max, when); if (when > at) out.n++ }
      continue
    }
    walk(x, at, out)
  }
}

const waterHere = (d: Journal['days'][string], device: string) =>
  (d.waterMlBy?.[device] ?? [0, 0]).reduce((s, n) => s + n, 0) + (d.waterBy?.[device] ?? [0, 0]).reduce((s, n) => s + n, 0)

export function markOf(j: Journal, device: string): SyncMark {
  const out = { n: 0, max: 0 }
  walk(j, Infinity, out)
  const water: Record<string, number> = {}
  for (const [k, d] of Object.entries(j.days)) { const w = waterHere(d, device); if (w) water[k] = w }
  return { at: out.max, water }
}

/** Changes still only on this phone: log entries newer than the last sync, days with water added here since, and his setup answers. */
export function unsavedCount(j: Journal, mark: SyncMark | null, device: string, setupUnsent: boolean): number {
  const out = { n: 0, max: 0 }
  walk({ days: j.days, itemKcal: j.itemKcal, weights: j.weights, foods: j.foods }, mark?.at ?? -Infinity, out)
  for (const [k, d] of Object.entries(j.days)) if (waterHere(d, device) > (mark?.water[k] ?? 0)) out.n++
  return out.n + (setupUnsent ? 1 : 0)
}

/** Before signing out: send everything at once, wait for it (up to `ms`), then count what still isn't in the account.
    0 means he can go; more means the warning sheet. */
export async function saveBeforeSignOut(sends: (() => Promise<unknown>)[], unsaved: () => number, ms = 5000): Promise<number> {
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    Promise.allSettled(sends.map(f => f())),
    new Promise(r => { timer = setTimeout(r, ms) }),
  ])
  clearTimeout(timer)
  return unsaved()
}

/* ---------- Pace ---------- */

/** An older plan for building muscle (or both) made before the pace set its calories: no pace on record */
export const olderPlan = (a: Answers) => made(a) && a.pace === undefined && (a.goal === 'recomp' || a.goal === 'muscle')

/** Which pace sheet he gets: tiles on a made plan with a choice; read-only on an uploaded plan, or when every pace
    lands on the safe floor */
export function paceSheetKind(a: Answers): 'pick' | 'plan' | 'lowest' {
  if (!made(a)) return 'plan'
  return paceOptions(a).length >= 2 ? 'pick' : 'lowest'
}
export const PACE_LINE = { plan: "Your plan's calories set this pace. To change it, upload a new plan with different calories.", lowest: "Your calories are already at the lowest we'll safely go." }

/** Continue with this pace changes nothing: it's the pace on record (an older plan has none, so any pick is a change) */
export const samePace = (a: Answers, pace: Pace | undefined) => pace === undefined || (!olderPlan(a) && pace === pickedPace(a))

/** His answers at a new pace, before the meals are made again: the pace, the calories it sets (replacing any he set
    himself), and losing fat with the app picking, the finish date it works out. The goal weight, a fixed date, a muscle
    goal's end date, protein, water and the training week all stay. */
export function paceAnswers(a: Answers, pace: Pace, today: string): Answers {
  const next: Answers = { ...a, pace }
  next.myCalories = makeTargets(next).calories
  if (a.goal === 'lose' && dateModeOf(a) === 'pick') {
    const f = finishOf(next, today)
    if (f?.date) next.byDate = f.date
  }
  return next
}

/** "Update your plan?" for a new pace: the calories, the meals, and what it does to the finish */
export function paceConfirmRows(a: Answers, next: Answers, today: string): Effect[] {
  const rows: Effect[] = [
    { label: 'Daily calories', value: `${fmt(a.myCalories ?? planNumbers(a).calories)} → ${fmt(next.myCalories ?? planNumbers(next).calories)}` },
    { label: 'Meals', value: `Made again to fit ${fmt(caloriesOf(next))} cal` },
  ]
  const was = finishOf(a, today), now = finishOf(next, today)
  if (!was || !now) return rows
  if (a.goal === 'lose' && dateModeOf(a) === 'pick') {
    if (a.byDate && next.byDate) rows.push({ label: 'Finish date', value: `${whenText(a.byDate, today, false)} → ${whenText(next.byDate, today, false)}` })
    rows.push({ label: 'Goal', value: `Stays ${now.big}` })
  } else {
    const end = dateModeOf(a) === 'fixed' && a.byDate ? a.byDate : a.byDate ?? addDays(today, 84)
    rows.push({ label: `By ${whenText(end, today, true)}`, value: `${was.big} → ${now.big}` })
  }
  return rows
}

/** The plan made again at the new pace: only its meals (and their rules) are taken. The training week, workout days and
    protein stay his, so what he burns, his workouts and protein can't move. */
export function withRemadePlan(at: Answers, r: ReadPlanResult): Answers {
  const plan = at.planDetail ?? { meals: [], rules: [], workout: [] }
  return {
    ...at,
    planMadeFor: madeFor(at),
    planFound: { summary: r.summary, estimated: false, found: [] },
    planDetail: { ...plan, meals: r.meals, rules: r.rules },
  }
}

/** A new pace, start to end: the answers at that pace, the plan made again, its meals taken. If making fails it throws,
    and nothing he has changes. make: the plan maker (makePlan), passed in so this can be tested. */
export async function remakeForPace(a: Answers, pace: Pace, today: string, make: (a: Answers) => Promise<ReadPlanResult>): Promise<Answers> {
  return remakeFor(paceAnswers(a, pace, today), make)
}

/** The plan made again for these answers, taking only its meals. Throws if making fails, and nothing he has changes. */
export async function remakeFor(at: Answers, make: (a: Answers) => Promise<ReadPlanResult>): Promise<Answers> {
  return withRemadePlan(at, await make(at))
}

/* ---------- Meals that follow the calories ---------- */

/** How far the meals may be from the day's calories and still fit */
export const MEALS_SLACK = 100
const caloriesOf = (a: Answers) => a.myCalories ?? planNumbers(a).calories

/** The plan's meals added up, as the day counts them: each meal's middle calories, and meals with no number share out
    what's left of the day's calories */
export function mealsTotal(a: Answers, today = todayKey()): number {
  return dayPlan(a, weekdayOf(today)).meals.reduce((s, m) => s + m.kcal, 0)
}

/** A made plan's meals fit its daily calories: no more than 100 apart. An uploaded plan's always do (they're never made). */
export function mealsFit(a: Answers, today = todayKey()): boolean {
  return !made(a) || Math.abs(caloriesOf(a) - mealsTotal(a, today)) <= MEALS_SLACK
}

/** A You-page change makes the meals again: a made plan whose daily calories moved, to where its meals no longer fit */
export function remakeNeeded(a: Answers, b: Answers, today = todayKey()): boolean {
  return made(a) && caloriesOf(a) !== caloriesOf(b) && !mealsFit(b, today)
}

/* ---------- Feedback ---------- */

/** Why feedback didn't send: only offline is it about the internet */
export const feedbackError = (online: boolean) => (online ? "Couldn't send. Try again in a minute." : "Couldn't send. Check your internet.")
