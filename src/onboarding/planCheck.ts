import type { Answers, Pace } from './answers'
import type { PlanDetail, PlanMeal, Range } from '../lib/readPlan'
import { floorCalories, maintenance } from './plan'

/* Checks a plan someone brought against their own body and goal.
   Plain maths with fixed rules, so the same plan and the same person always
   get the same answer. The AI only reads the plan. It never judges it.
   The app checks numbers. It does not rewrite anyone's diet.
   Starting points from published guidance, not medical advice. */

/** note is information only, never a problem to fix. */
export type Verdict = 'ok' | 'look' | 'stop' | 'note'
/** fix is the one thing the app may change when a plan misses: the daily calorie target. It never rewrites meals. */
export interface Check { key: string; verdict: Verdict; title: string; detail: string; fix?: number }

const KCAL_PER_KG = 7700          // energy in a kilo of body fat, the usual working figure
const BURN_MARGIN = 0.1           // what you burn is an estimate, give or take a tenth
const PROTEIN_PER_KG: Range = [1.6, 2.2]
const SUMS_SLACK = 0.05           // the plan's own maths may be off by this much before we say so
/** Share of body weight lost a week at each pace. Fat loss sits between half and one percent. */
export const PACE_RATE: Record<Pace, number> = { easy: 0.5, steady: 0.75, hard: 1.0 }

const fmt = (n: number) => Math.round(n).toLocaleString('en-IN')
const mid = (r: Range) => (r[0] + r[1]) / 2
const kg = (n: number) => (Math.round(n * 10) / 10).toFixed(1).replace('.0', '')

/** Adds up the meals. Null when any meal has no number. */
export function mealTotal(meals: PlanMeal[], what: 'calories' | 'protein'): Range | null {
  if (!meals.length || meals.some(m => !m[what])) return null
  return [meals.reduce((n, m) => n + m[what]![0], 0), meals.reduce((n, m) => n + m[what]![1], 0)]
}

/** Kilos lost a week on this plan, as a low and high guess, since burn is an estimate. */
export function weeklyLoss(a: Answers, calories: number): Range {
  const burn = maintenance(a)
  const at = (b: number) => ((b - calories) * 7) / KCAL_PER_KG
  return [at(burn * (1 - BURN_MARGIN)), at(burn * (1 + BURN_MARGIN))]
}

/** Daily calories for a pace, never under the safe floor. floored is true when the floor cut it short. */
export function targetCalories(a: Answers, pace: Pace): { calories: number; floored: boolean } {
  const want = maintenance(a) - ((PACE_RATE[pace] / 100) * a.weight * KCAL_PER_KG) / 7
  const floor = floorCalories(a)
  return { calories: Math.round(Math.max(want, floor) / 50) * 50, floored: want < floor }
}

/** The plan's own workout week tells us how much they train. Failing that, the days they typed. */
export function withPlanTraining(a: Answers, plan: PlanDetail): Answers {
  const days = plan.workout.length === 7 ? plan.workout.filter(d => !d.rest).length : a.myWorkoutDays
  if (days === undefined) return a
  return { ...a, workouts: days === 0 ? 'none' : days <= 2 ? 'some' : days <= 4 ? 'regular' : 'lots' }
}

const HAND_BACK = 'Take that number to whoever wrote your meals.'
function fixLine(a: Answers, pace: Pace): { text: string; calories: number } {
  const t = targetCalories(a, pace)
  return {
    calories: t.calories,
    text: t.floored
      ? `For ${pace} you'd eat about ${fmt(t.calories)} a day, the lowest we'll run. The rest has to come from moving more.`
      : `For ${pace} you'd eat about ${fmt(t.calories)} a day. ${HAND_BACK}`,
  }
}

/** People who have lifted before and carry fat to lose rebuild muscle even in a deficit (Barakat 2020).
    Waist at half the height or more is the "fat to lose" line NICE uses. */
function returning(a: Answers): boolean {
  return a.experience !== undefined && a.experience !== 'new' && a.waist / a.height >= 0.5
}

/** Which pace this plan works out to for this person. Null when it's off both ends. */
export function paceOf(percentAWeek: number): Pace | null {
  if (percentAWeek < 0.375 || percentAWeek > 1.1) return null
  return percentAWeek < 0.625 ? 'easy' : percentAWeek < 0.875 ? 'steady' : 'hard'
}

/** daily is the number the person confirmed or typed. It wins over the plan's own total for pace and protein. */
export function checkPlan(answers: Answers, plan: PlanDetail, daily?: { calories: number; protein: number }): Check[] {
  const a = withPlanTraining(answers, plan)
  const out: Check[] = []
  const meals = plan.meals
  // The confirm screen starts at the middle of the plan's range. Any change there is theirs and wins.
  const read = (r: Range | null | undefined, typed?: number): Range | null | undefined =>
    typed !== undefined && (!r || typed !== Math.round(mid(r))) ? [typed, typed] : r
  const calories = read(plan.caloriesRange ?? mealTotal(meals, 'calories'), daily?.calories)
  const protein = read(plan.proteinRange ?? mealTotal(meals, 'protein'), daily?.protein)

  // 1. Does the plan agree with itself?
  const added = mealTotal(meals, 'calories')
  if (plan.caloriesRange && added) {
    const off = Math.abs(mid(added) - mid(plan.caloriesRange)) / mid(plan.caloriesRange)
    const changed = daily && calories && calories[0] === calories[1] && calories[0] !== Math.round(mid(plan.caloriesRange))
      ? ` You changed it to ${fmt(calories[0])}, so we're going by your number.` : ''
    out.push(off <= SUMS_SLACK
      ? { key: 'sums', verdict: 'ok', title: 'The meals add up', detail: `Your meals come to about ${fmt(mid(added))}, which matches the total on the plan.${changed}` }
      : { key: 'sums', verdict: 'look', title: "The meals don't add up", detail: `The plan says ${fmt(mid(plan.caloriesRange))} a day, but its meals come to about ${fmt(mid(added))}.${changed || " We'll go by the meals."}` })
  }

  if (calories) {
    const cal = mid(calories)
    const burn = maintenance(a)
    const noCut = a.health.includes('pregnant') || a.health.includes('eating')

    // 2. Never below the safe floor
    if (calories[0] < floorCalories(a)) {
      out.push({ key: 'floor', verdict: 'stop', title: 'Too little food', detail: `This plan goes under ${fmt(floorCalories(a))} calories a day. That's lower than we'll run without a doctor or dietitian behind it.` })
    }

    // 3. Does the food match the goal and the pace?
    const [low, high] = weeklyLoss(a, cal)
    const loss = (low + high) / 2
    const percent = (loss / a.weight) * 100
    const range = `${kg(Math.max(low, 0))} to ${kg(Math.max(high, 0))} kg a week`
    const cutting = a.goal === 'lose' || a.goal === 'recomp'
    if (cutting && noCut) {
      out.push({ key: 'pace', verdict: 'stop', title: 'No cutting for now', detail: "From what you told us about your health, we won't run a plan that eats under what you burn." })
    } else if (a.goal === 'lose') {
      const pace = paceOf(percent)
      const want = fixLine(a, a.pace ?? 'steady')
      if (loss <= 0) out.push({ key: 'pace-miss', verdict: 'look', title: "This won't take weight off", detail: `You burn about ${fmt(burn)} a day and the plan gives you ${fmt(cal)}. That holds your weight where it is. ${want.text}`, fix: want.calories })
      else if (percent > 1.1) { const hard = fixLine(a, 'hard'); out.push({ key: 'pace', verdict: 'stop', title: 'Harder than a coach would go', detail: `About ${range}. That's more than one percent of your weight, which costs muscle and is tough to keep up. ${hard.text}`, fix: hard.calories }) }
      else if (!pace) out.push({ key: 'pace', verdict: 'look', title: 'Slower than easy', detail: `About ${range}. It works, but the change will take a while to show. ${fixLine(a, a.pace ?? 'easy').text}`, fix: fixLine(a, a.pace ?? 'easy').calories })
      else if (a.pace && a.pace !== pace) out.push({ key: 'pace', verdict: 'look', title: `This plan runs ${pace}, you picked ${a.pace}`, detail: `About ${range}. ${want.text} Or keep the plan and we'll call the pace ${pace}.`, fix: want.calories })
      else out.push({ key: 'pace', verdict: 'ok', title: `A ${pace} pace`, detail: `You burn about ${fmt(burn)} a day and the plan gives you ${fmt(cal)}. That's about ${range}.` })
    } else if (a.goal === 'recomp') {
      if (loss <= 0) out.push({ key: 'pace-miss', verdict: 'look', title: 'No fat will come off', detail: `You burn about ${fmt(burn)} a day and the plan gives you ${fmt(cal)}. For losing fat while you build, it needs to sit a little under. ${fixLine(a, 'easy').text}`, fix: fixLine(a, 'easy').calories })
      else if (percent > 1.1) out.push({ key: 'pace', verdict: 'stop', title: 'Too hard to build on', detail: `About ${range}. On a cut this deep the body holds on to muscle at best. It won't add any. ${fixLine(a, 'easy').text}`, fix: fixLine(a, 'easy').calories })
      else if (percent > 0.5 && returning(a)) out.push({ key: 'pace', verdict: 'ok', title: 'Right for you: fat first, muscle comes back', detail: `You burn about ${fmt(burn)} a day and the plan gives you ${fmt(cal)}, about ${range}. You've trained before and have fat to lose, so muscle tends to come back even while you eat under what you burn.` })
      else if (percent > 0.5) out.push({ key: 'pace', verdict: 'look', title: 'This is a fat-loss plan', detail: `You burn about ${fmt(burn)} a day and the plan gives you ${fmt(cal)}, about ${range}. Fat will come off well. Muscle will come slower than on a smaller cut. ${fixLine(a, 'easy').text}`, fix: fixLine(a, 'easy').calories })
      else out.push({ key: 'pace', verdict: 'ok', title: 'A small cut, right for building', detail: `You burn about ${fmt(burn)} a day and the plan gives you ${fmt(cal)}. Fat goes slowly while the training builds.` })
    } else if (a.goal === 'muscle') {
      out.push(cal >= burn
        ? { key: 'pace', verdict: 'ok', title: 'Enough food to grow', detail: `The plan gives you ${fmt(cal)} against the ${fmt(burn)} you burn.` }
        : { key: 'pace-miss', verdict: 'look', title: 'Not enough food to grow', detail: `You burn about ${fmt(burn)} a day and the plan gives you ${fmt(cal)}. Muscle needs a little extra, about ${fmt(Math.round((burn + 250) / 50) * 50)} a day. ${HAND_BACK}`, fix: Math.round((burn + 250) / 50) * 50 })
    }
  }

  // 4. Protein for the body it has to feed
  if (protein && !a.health.includes('kidney')) {
    const ref = Math.min(a.weight, 25 * (a.height / 100) ** 2)   // same reference weight the plan maths uses
    const perKg = mid(protein) / ref
    const g = `${fmt(mid(protein))} g`
    const want = `${fmt(ref * PROTEIN_PER_KG[0])} to ${fmt(ref * PROTEIN_PER_KG[1])} g`
    if (perKg < PROTEIN_PER_KG[0]) out.push({ key: 'protein', verdict: 'look', title: 'Protein is on the low side', detail: `The plan has ${g}. For your size, ${want} holds on to muscle better.` })
    else if (perKg > PROTEIN_PER_KG[1] * 1.15) out.push({ key: 'protein', verdict: 'look', title: 'More protein than you need', detail: `The plan has ${g}. Past ${fmt(ref * PROTEIN_PER_KG[1])} g the extra doesn't add muscle. It only takes room from other food.` })
    else out.push({ key: 'protein', verdict: 'ok', title: 'Protein is right', detail: `The plan has ${g}. For your size, ${want} is the range that builds and holds muscle.` })
  } else if (protein) {
    out.push({ key: 'protein', verdict: 'look', title: 'Check the protein with your doctor', detail: `The plan has ${fmt(mid(protein))} g. With a kidney condition, that number should come from them.` })
  }

  // 5. Is there training behind the goal?
  if (plan.workout.length || a.myWorkoutDays !== undefined) {
    const days = plan.workout.length ? plan.workout.filter(d => !d.rest).length : a.myWorkoutDays!
    const need = a.goal === 'recomp' || a.goal === 'muscle' ? 3 : 2
    out.push(days >= need
      ? { key: 'train', verdict: 'ok', title: `${days} training days`, detail: days >= 6 ? 'Plenty. Watch that the one rest day is a real one.' : 'Enough to hold muscle while the food does its part.' }
      : { key: 'train', verdict: 'look', title: `Only ${days} training ${days === 1 ? 'day' : 'days'}`, detail: `For this goal a coach would want at least ${need} days with weights or resistance.` })
  }

  // 6. Numbers nobody can pin down
  const soft = meals.filter(m => m.soft || m.estimated)
  if (soft.length) {
    const share = added ? Math.round((soft.reduce((n, m) => n + (m.calories ? mid(m.calories) : 0), 0) / mid(added)) * 100) : 0
    out.push({
      key: 'soft', verdict: 'note',
      title: `${soft.map(m => m.name.replace(/\s*\(.*\)$/, '')).join(' and ')} ${soft.length === 1 ? 'is a rough number' : 'are rough numbers'}`,
      detail: `Nobody knows the exact count there.${share ? ` That's about ${share} percent of your day.` : ''} We'll treat it as a guess, not a fact.`,
    })
  }

  return out
}

/** One line for the top of the screen. */
export function headline(checks: Check[]): string {
  if (checks.some(c => c.verdict === 'stop')) return "We wouldn't run this plan as it is."
  // Food that doesn't match the goal is the one miss that changes the whole answer
  if (checks.some(c => c.key === 'pace-miss')) return "This plan doesn't match your goal yet."
  const looks = checks.filter(c => c.verdict === 'look').length
  return looks === 0 ? 'Your plan checks out.' : looks === 1 ? 'Your plan works. One thing to know.' : `Your plan works. ${looks} things to know.`
}
