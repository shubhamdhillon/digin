/* One burn number, and changes that count from today: past days keep the numbers they had, Start never moves. */
import { describe, expect, test } from 'vitest'
import { defaultAnswers, type Answers } from '../onboarding/answers'
import { burnOf, floorCalories, maintenance, withPlanTraining } from '../onboarding/plan'
import { PACE_RATE } from '../onboarding/planCheck'
import type { PlanMeal } from '../lib/readPlan'
import { makeTargets } from '../lib/makePlan'
import { coachOf, coachOn, entryOf, withPlanEntry } from './plan'
import { evalDay, makeCtx } from './score'
import { emptyDay, type Journal } from './log'
import { startAndNow, withWeight } from './weight'
import { applyAnswers, confirmRows, planMoves, withTrainingDays } from './you'

const TODAY = '2026-12-18'       // a Friday
const YESTERDAY = '2026-12-17'   // a Thursday: a gym day in this plan

const meal = (name: string, time: string, kcal: number): PlanMeal =>
  ({ name, anchor: 'unknown', time, items: [`${name} as planned`], calories: [kcal, kcal], estimated: false, soft: false, options: [] })

/** An uploaded plan: four meals, 1,900 a day, the gym on Monday and Thursday. The plan log's first entry already made. */
function uploaded(more: Partial<Answers> = {}): Answers {
  const a: Answers = {
    ...defaultAnswers, planSource: 'upload', goal: 'lose', sex: 'male', age: 32, height: 178, weight: 86,
    workday: 'sitting', steps: 'some', myCalories: 1900, myProtein: 130, myWaterMl: 3000, myNumbersSet: true, myWorkoutDays: 2,
    planDetail: {
      meals: [meal('Breakfast', '08:00', 450), meal('Lunch', '13:00', 600), meal('Snack', '17:00', 250), meal('Dinner', '20:00', 600)],
      rules: [],
      workout: [
        { day: 'mon', focus: 'Push', rest: false }, { day: 'tue', rest: true }, { day: 'wed', rest: true },
        { day: 'thu', focus: 'Pull', rest: false }, { day: 'fri', rest: true }, { day: 'sat', rest: true }, { day: 'sun', rest: true },
      ],
    },
    ...more,
  }
  return { ...a, planLog: [entryOf(a, '')] }
}

const journal = (days: Journal['days']): Journal => ({ start: '2026-12-01', joined: '2026-12-01', days })
/** Yesterday: the plan eaten, 700 on top, and the gym skipped */
const overYesterday = () => journal({
  [YESTERDAY]: { ...emptyDay(), extras: [{ cat: 'other', text: 'pizza', kcal: 700, at: 1200, id: 'x1' }], workout: { status: 'skip' } },
})
const judgeOn = (a: Answers, j: Journal, key: string) => evalDay(makeCtx(a, j, TODAY, 14 * 60), key)

describe('one burn number', () => {
  test("setup's burn is the day maths' burn, training included", () => {
    const a = uploaded()
    const setupShows = Math.round(maintenance(withPlanTraining(a, a.planDetail!)) / 10) * 10   // the burn screen in setup
    expect(coachOf(a).burn).toBe(setupShows)
    expect(Math.round(burnOf(a) / 10) * 10).toBe(setupShows)
    // The old day maths left the training out
    expect(maintenance(a)).toBeLessThan(burnOf(a))
  })

  test("the day's unit is that burn minus the target, at least 250", () => {
    const a = uploaded()
    const c = coachOf(a)
    expect(c.unit).toBe(Math.max(250, Math.round(c.burn - c.target)))
  })

  test('a made plan whose written week and training days agree gets the same calories as before', () => {
    const a: Answers = {
      ...uploaded(), planSource: 'make', myWorkoutDays: 2, pace: 'steady',
    }
    // The old way: training from the training days, burn without the written week
    const at: Answers = { ...a, path: 'build', workouts: 'some' }
    const old = Math.round(Math.max(maintenance(at) - ((PACE_RATE.steady / 100) * a.weight * 7700) / 7, floorCalories(at)) / 50) * 50
    expect(makeTargets(a).calories).toBe(old)
  })
})

describe('changes count from today', () => {
  test("changing sex today leaves yesterday's mark as it was", () => {
    const a = uploaded()
    const j = overYesterday()
    const before = judgeOn(a, j, YESTERDAY)
    const b = withPlanEntry(a, { ...a, sex: 'female' }, TODAY)
    const after = judgeOn(b, j, YESTERDAY)
    expect(after.cost).toBe(before.cost)
    expect(after.settled).toBe(before.settled)
    // Today uses the new numbers
    expect(coachOn(b, coachOf(b), TODAY).burn).toBe(coachOf({ ...a, sex: 'female' }).burn)
    expect(coachOf(b).burn).not.toBe(coachOf(a).burn)
    // Without the log, the change would have rewritten yesterday
    expect(judgeOn({ ...b, planLog: undefined }, j, YESTERDAY).cost).not.toBe(before.cost)
  })

  test("changing training days today leaves yesterday's workout, and its skip, as they were", () => {
    const a = uploaded()
    const j = overYesterday()
    const before = judgeOn(a, j, YESTERDAY)
    expect(before.plan.workout).not.toBeNull()
    expect(before.skippedWorkout).toBe(true)
    const b = withPlanEntry(a, applyAnswers(a, withTrainingDays(a, ['mon', 'wed'])), TODAY)
    const after = judgeOn(b, j, YESTERDAY)
    expect(after.plan.workout).not.toBeNull()
    expect(after.skippedWorkout).toBe(true)
    expect(after.missed).toBe(before.missed)
    expect(after.cost).toBe(before.cost)
    // From today the new week applies: no Thursday gym
    expect(judgeOn(b, j, '2026-12-24').plan.workout).toBeNull()
  })

  test('a save that moves nothing adds no entry; two changes on one day keep one entry for it', () => {
    const a = uploaded()
    expect(withPlanEntry(a, { ...a, gymTime: 18 * 60 }, TODAY).planLog).toHaveLength(1)
    const once = withPlanEntry(a, { ...a, sex: 'female' }, TODAY)
    const twice = withPlanEntry(once, { ...once, age: 40 }, TODAY)
    expect(twice.planLog!.map(e => e.from)).toEqual(['', TODAY])
  })
})

describe('Start and Now', () => {
  test('changing weight on the You page moves Now, never Start', () => {
    const a = uploaded({ startKg: 86 })
    const j = journal({})
    expect(startAndNow(a, j)).toEqual({ start: 86, now: 86 })
    const b = applyAnswers(a, { weight: 83.5 })
    expect(startAndNow(b, j)).toEqual({ start: 86, now: 83.5 })
  })

  test("with weigh-ins, the You page's weight replaces today's weigh-in and Now follows it", () => {
    const a = uploaded({ startKg: 86, weighIn: 'fri' })
    let j = journal({})
    j = withWeight(j, '2026-12-04', 86)
    j = withWeight(j, '2026-12-11', 85.5)
    j = withWeight(j, TODAY, 85)
    const before = startAndNow(a, j)
    const b = applyAnswers(a, { weight: 84 })
    const after = startAndNow(b, withWeight(j, TODAY, 84))
    expect(after.start).toBe(86)
    expect(after.now).toBeLessThan(before.now)
  })
})

describe('the confirm sheet lists what you burn', () => {
  test('only burn moves (sex on an uploaded plan): the sheet still appears and lists it', () => {
    const a = uploaded()
    const b = applyAnswers(a, { sex: 'female' })
    expect(planMoves(a, b).map(m => m.key)).toEqual(['burn'])
    const row = confirmRows(a, b).find(r => r.label === 'What you burn')
    expect(row?.value).toMatch(/^[\d,]+ cal → [\d,]+ cal$/)
  })
})
