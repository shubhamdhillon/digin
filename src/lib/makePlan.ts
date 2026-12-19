/* Asks /api/make-plan for a starting plan. The targets are worked out here first,
   with the same maths the plan check uses, so the plan it makes passes its own check. */
import { buildPlan, burnOf, floorCalories, noCutOf, withPlanTraining } from '../onboarding/plan'
import { targetCalories } from '../onboarding/planCheck'
import type { Answers, Pace } from '../onboarding/answers'
import type { ReadPlanResult } from './readPlan'

export class MakePlanError extends Error {}

/** The error a failed make shows */
export const makeError = (e: unknown) => (e instanceof MakePlanError ? e.message : "That didn't work. Try again.")

/** What the plan was made from. A change to any of these means making it again. */
export const madeFor = (a: Answers) =>
  [a.diet, a.myWorkoutDays, a.workoutTypes.join('+'), a.goal, a.experience, a.weight, a.wake, a.sleep, a.workStart, a.workEnd, a.gymTime, a.health.join('+'), a.pace ?? 'steady'].join('|')

const trainingLevel = (days: number): Answers['workouts'] => (days === 0 ? 'none' : days <= 2 ? 'some' : days <= 4 ? 'regular' : 'lots')

/** His answers as the built plan reads them: how much he trains comes from the plan's written week, through the same
    rule as burnOf, or his training days (3 while nothing is known yet) */
export function madeAnswers(a: Answers): Answers {
  const trained = withPlanTraining(a, a.planDetail ?? { meals: [], rules: [], workout: [] })
  return { ...trained, path: 'build', workouts: trained === a ? trainingLevel(a.myWorkoutDays ?? 3) : trained.workouts }
}

/** Share of body weight a week for losing fat and building muscle together, or building muscle: Easy and Steady.
    (Lose fat's paces are PACE_RATE in planCheck.) */
export const GAIN_RATE = { easy: 0.25, steady: 0.5 } as const
/** Losing fat and building muscle never eats more than this under burn; building muscle never more than this over */
export const GAIN_CAP = 400

/** A goal the pace sets: losing fat, both, or building muscle, unless his health answers mean no cutting */
export const pacedGoal = (a: Answers) => (a.goal === 'lose' || a.goal === 'recomp' || a.goal === 'muscle') && !noCutOf(a)
/** The paces a goal offers, slowest first */
export const pacesFor = (a: Answers): Pace[] => (a.goal === 'lose' ? ['easy', 'steady', 'hard'] : ['easy', 'steady'])

/** The day's calories a pace really sets on a plan the app makes, after the safe floor. The one place they're worked
    out, so the pace step can never show a number the plan won't deliver. */
export function paceCalories(a: Answers, pace: Pace): number {
  const at = madeAnswers(a)
  if (!pacedGoal(a)) return buildPlan(at).calories
  const burn = burnOf(at)
  if (a.goal === 'lose') return targetCalories(at, pace, burn).calories
  const rate = GAIN_RATE[pace === 'easy' ? 'easy' : 'steady']
  const step = Math.min(GAIN_CAP, ((rate / 100) * a.weight * 7700) / 7)
  let calories = Math.round(Math.max(a.goal === 'muscle' ? burn + step : burn - step, floorCalories(at)) / 50) * 50
  // Rounding to 50 never takes it past the cap
  while (Math.abs(calories - burn) > GAIN_CAP) calories += calories > burn ? -50 : 50
  return calories
}

/** The day's calories and protein for a plan the app makes. */
export function makeTargets(a: Answers): { calories: number; protein: number } {
  const at = madeAnswers(a)
  const built = buildPlan(at)
  // Older plans for losing fat and building muscle, or building muscle, were made before the pace set their calories:
  // with no pace saved they keep the rule they were made with. (Losing fat with no pace has always meant Steady.)
  const older = a.pace === undefined && (a.goal === 'recomp' || a.goal === 'muscle')
  const calories = pacedGoal(a) && !older ? paceCalories(a, a.pace ?? 'steady') : built.calories
  const ref = Math.min(a.weight, 25 * (a.height / 100) ** 2)
  const protein = a.health.includes('kidney') ? built.protein : Math.max(built.protein, Math.round((ref * 1.6) / 5) * 5)
  return { calories, protein }
}

/** calories: the day's calories to make the meals for, when they aren't the worked-out ones (his own number from the
    plan check, or a change on the You page) */
export async function makePlan(a: Answers, again = 0, forCalories?: number): Promise<ReadPlanResult> {
  const { protein } = makeTargets(a)
  const calories = forCalories ?? makeTargets(a).calories
  const body = {
    calories, protein,
    diet: a.diet ?? 'veg', goal: a.goal ?? 'steady', sex: a.sex ?? 'unsaid', age: a.age, weight: a.weight,
    experience: a.experience ?? 'new', days: a.myWorkoutDays ?? 3, place: a.workoutTypes.includes('home') ? 'home' : 'gym',
    wake: a.wake, sleep: a.sleep, workStart: a.workStart, workEnd: a.workEnd, gymTime: a.gymTime,
    health: a.health, avoid: a.skips.join(', ') || undefined, again,
  }
  const ctrl = new AbortController()
  const timer = window.setTimeout(() => ctrl.abort(), 80000)
  let res: Response
  try {
    res = await fetch('/api/make-plan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal })
  } catch {
    // Only blame the connection when the phone really is offline
    throw new MakePlanError(navigator.onLine === false ? "You're offline. Try again once you're back." : ctrl.signal.aborted ? 'That took too long. Try again.' : "That didn't go through. Try again.")
  } finally {
    window.clearTimeout(timer)
  }
  if (!res.ok) {
    const { error } = await res.json().catch(() => ({ error: '' }))
    throw new MakePlanError(
      error === 'busy' ? "We're making a lot of plans right now. Try again in a minute."
      : error === 'not-set-up' ? "Making plans isn't switched on in this version yet."
      : "That didn't work. Try again.",
    )
  }
  return res.json()
}
