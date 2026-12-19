/* Asks /api/make-plan for a starting plan. The targets are worked out here first,
   with the same maths the plan check uses, so the plan it makes passes its own check. */
import { buildPlan, burnOf, withPlanTraining } from '../onboarding/plan'
import { targetCalories } from '../onboarding/planCheck'
import type { Answers } from '../onboarding/answers'
import type { ReadPlanResult } from './readPlan'

export class MakePlanError extends Error {}

const trainingLevel = (days: number): Answers['workouts'] => (days === 0 ? 'none' : days <= 2 ? 'some' : days <= 4 ? 'regular' : 'lots')

/** His answers as the built plan reads them: how much he trains comes from the plan's written week, through the same
    rule as burnOf, or his training days (3 while nothing is known yet) */
export function madeAnswers(a: Answers): Answers {
  const trained = withPlanTraining(a, a.planDetail ?? { meals: [], rules: [], workout: [] })
  return { ...trained, path: 'build', workouts: trained === a ? trainingLevel(a.myWorkoutDays ?? 3) : trained.workouts }
}

/** The day's calories and protein for a plan the app makes. */
export function makeTargets(a: Answers): { calories: number; protein: number } {
  const at = madeAnswers(a)
  const built = buildPlan(at)
  const noCut = built.calories >= burnOf(at) - 60   // health or a light frame: the built plan already refused to cut
  const calories = a.goal === 'lose' && !noCut ? targetCalories(at, a.pace ?? 'steady').calories : built.calories
  const ref = Math.min(a.weight, 25 * (a.height / 100) ** 2)
  const protein = a.health.includes('kidney') ? built.protein : Math.max(built.protein, Math.round((ref * 1.6) / 5) * 5)
  return { calories, protein }
}

export async function makePlan(a: Answers, again = 0): Promise<ReadPlanResult> {
  const { calories, protein } = makeTargets(a)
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
