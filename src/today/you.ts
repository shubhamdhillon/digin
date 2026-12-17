/*
  The You page: his plan's numbers, his setup answers as rows, and what a change to one of them does.
  Everything here is worked out from the answers alone, so it can be tested without a screen.
*/
import { buildPlan, fmtLitres, maintenance } from '../onboarding/plan'
import { lowestHealthy, type Answers, type Goal, type Steps, type Workday } from '../onboarding/answers'
import { madeAnswers, makeTargets } from '../lib/makePlan'
import { fmtTime, workoutWeek, WEEKDAYS, DAY_NAME, type Weekday } from './plan'
import type { Journal } from './log'

/** The app's version, "0.12", from package.json */
export const VERSION = __VERSION__.split('.').slice(0, 2).join('.')

const fmt = (n: number) => Math.round(n).toLocaleString('en-IN')
const round = (n: number, to: number) => Math.round(n / to) * to
/** "82" or "82.4": kilos to one decimal, no trailing ".0" */
export const kgText = (n: number) => String(Math.round(n * 10) / 10)
/** "14 March" */
export const dayText = (key: string) => new Date(`${key}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })

/* ---------- The plan's numbers ---------- */

export interface PlanNumbers { calories: number; protein: number; waterMl: number; workouts: number }

export function planNumbers(a: Answers): PlanNumbers {
  const p = buildPlan(a)
  return { calories: Math.round(p.calories), protein: p.protein, waterMl: p.waterMl, workouts: Object.keys(workoutWeek(a)).length }
}

const made = (a: Answers) => a.planSource === 'make'
const uploaded = (a: Answers) => a.planSource === 'upload'

/** A made plan's calories that he set himself (setup's plan check, or the stepper), not the ones worked out */
export const ownCalories = (a: Answers) => made(a) && a.myCalories !== makeTargets(a).calories

/** His answers after a change. A made plan's numbers follow the answers they're worked out from,
    unless he set them himself. Its meals stay as they were made. An uploaded plan's numbers never move. */
export function applyAnswers(a: Answers, patch: Partial<Answers>): Answers {
  const next: Answers = { ...a, ...patch }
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

/* ---------- What this changes ---------- */

export interface Effect { label: string; value: string }

/** The numbers a change moves, old → new, and the finish date. none: the line to show when no number moves. */
export function effects(a: Answers, b: Answers, nowKg: number): { rows: Effect[]; none: string | null } {
  const p0 = planNumbers(a), p1 = planNumbers(b)
  const rows: Effect[] = []
  if (p0.calories !== p1.calories) rows.push({ label: 'Daily calories', value: `${fmt(p0.calories)} → ${fmt(p1.calories)}` })
  else if (ownCalories(a) && makeTargets(a).calories !== makeTargets(b).calories) {
    rows.push({ label: 'Daily calories', value: `Stays ${fmt(p1.calories)}, your own number` })
  }
  if (p0.protein !== p1.protein) rows.push({ label: 'Protein', value: `${p0.protein} g → ${p1.protein} g` })
  if (p0.waterMl !== p1.waterMl) rows.push({ label: 'Water', value: `${fmtLitres(p0.waterMl)} L → ${fmtLitres(p1.waterMl)} L` })
  if (p0.workouts !== p1.workouts) rows.push({ label: 'Workouts', value: `${p0.workouts} → ${p1.workouts} a week` })
  if (made(a) && a.goal !== b.goal) rows.push({ label: 'Meals', value: 'Stay as they are' })
  if (a.target !== b.target && b.target !== undefined) {
    rows.push({ label: 'Journey', value: kgLeft(b.goal, b.target, nowKg) ?? "You're there already" })
  }
  const none = rows.length ? null : uploaded(a) ? 'Your uploaded plan sets these numbers.' : 'Your plan numbers stay the same.'
  if (b.byDate) {
    rows.push({ label: 'Finish date', value: a.byDate && a.byDate !== b.byDate ? `${dayText(a.byDate)} → ${dayText(b.byDate)}` : `Stays ${dayText(b.byDate)}` })
  }
  return { rows, none }
}

/* ---------- The rows ---------- */

export type RowId =
  | 'goal' | 'target' | 'date'
  | 'weight' | 'height' | 'age' | 'sex'
  | 'times' | 'work' | 'gym' | 'workday' | 'steps'
  | 'days' | 'place' | 'weighIn'

export interface RowDef { id: RowId; label: string; keys: (keyof Answers)[]; setup?: string }

export const ROWS: Record<RowId, RowDef> = {
  goal: { id: 'goal', label: 'Goal', keys: ['goal'], setup: 'goal' },
  target: { id: 'target', label: 'Goal weight', keys: ['target'] },
  date: { id: 'date', label: 'Finish date', keys: ['byDate'], setup: 'date' },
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
  { title: 'Goal', rows: ['goal', 'target', 'date'] },
  { title: 'About you', rows: ['weight', 'height', 'age', 'sex'] },
  { title: 'Your day', rows: ['times', 'work', 'gym', 'workday', 'steps'] },
  { title: 'Training and check-ins', rows: ['days', 'place', 'weighIn'] },
]

/** Whether a row's answer means anything for him */
export function applies(a: Answers, id: RowId): boolean {
  if (id === 'target') return a.goal === 'lose' || a.goal === 'muscle'
  if (id === 'date') return !!a.byDate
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
    case 'date': return { text: a.byDate ? dayText(a.byDate) : 'Not set', hint: !a.byDate }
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
  const keep = maintenance(at)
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
