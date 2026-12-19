/* The You page: what a change does to the plan, the drift notice, and what's still only on this phone before sign-out. */
import { describe, expect, test, vi } from 'vitest'
import { defaultAnswers, type Answers } from '../onboarding/answers'
import { makeTargets } from '../lib/makePlan'
import { stampJournal } from './merge'
import { emptyDay, withDay, type Journal } from './log'
import {
  applies, applyAnswers, confirmLine, confirmRows, drift, feedbackError, GROUPS, kgLeft, markOf, PACE_LINE, paceAnswers, paceConfirmRows,
  mealsFit, mealsTotal, paceSheetKind, planMoves, planNumbers, remakeFor, remakeForPace, remakeNeeded, rowValue, samePace, savedToast, saveBeforeSignOut, unsavedCount, withTrainingDays,
} from './you'
import type { ReadPlanResult } from '../lib/readPlan'
import { coachOf, coachOn, entryOf, withPlanEntry, WEEKDAYS } from './plan'

/** A plan the app made, with the numbers it worked out */
function madePlan(more: Partial<Answers> = {}): Answers {
  const a: Answers = {
    ...defaultAnswers, planSource: 'make', goal: 'lose', sex: 'male', age: 32, height: 175, weight: 84,
    workday: 'sitting', steps: 'some', myWorkoutDays: 4, byDate: '2027-03-14', myNumbersSet: true, ...more,
  }
  const t = makeTargets(a)
  return { ...a, myCalories: t.calories, myProtein: t.protein }
}
const uploadedPlan = (more: Partial<Answers> = {}): Answers => ({
  ...defaultAnswers, planSource: 'upload', goal: 'lose', weight: 84, myCalories: 1900, myProtein: 120, myWaterMl: 3000,
  myWorkoutDays: 5, byDate: '2027-03-14', myNumbersSet: true, ...more,
})
const moves = (a: Answers, patch: Partial<Answers>) => planMoves(a, applyAnswers(a, patch))
const rowOf = (a: Answers, patch: Partial<Answers>, label: string) =>
  confirmRows(a, applyAnswers(a, patch)).find(x => x.label === label)?.value

describe('saving an answer: confirm only when a plan number moves', () => {
  test('a new weight on a made plan moves burn, calories and water: the confirm sheet lists them, old → new', () => {
    const a = madePlan()
    const b = applyAnswers(a, { weight: 92 })
    expect(b.myCalories).toBe(makeTargets(b).calories)
    expect(moves(a, { weight: 92 }).map(m => m.key)).toEqual(['burn', 'calories', 'waterMl'])
    expect(rowOf(a, { weight: 92 }, 'Daily calories')).toBe(`${planNumbers(a).calories.toLocaleString('en-IN')} → ${planNumbers(b).calories.toLocaleString('en-IN')}`)
    expect(rowOf(a, { weight: 92 }, 'Water')).toBe('3 L → 3.25 L')
    expect(rowOf(a, { weight: 92 }, 'Workouts')).toBeUndefined()
  })

  test('the confirm sheet keeps the meals on a made plan and the finish date as it is', () => {
    const a = madePlan()
    expect(rowOf(a, { weight: 92 }, 'Meals')).toBe('Stay as they are (they still fit)')
    expect(rowOf(a, { weight: 92 }, 'Finish date')).toBe('Stays 14 March')
    expect(confirmLine(applyAnswers(a, { weight: 92 }), 'weight')).toBe('Your weight changes to 92 kg. This is what moves from today.')
    expect(confirmLine(applyAnswers(a, withTrainingDays(a, ['mon', 'wed'])), 'days')).toBe('Your training days change to 2 a week. This is what moves from today.')
  })

  test('nothing moves: no confirm, saved at once with "plan stays the same"', () => {
    const a = madePlan()
    expect(moves(a, { gymTime: 18 * 60 })).toEqual([])
    expect(moves(a, { byDate: '2027-04-02' })).toEqual([])
    expect(savedToast(a, applyAnswers(a, { gymTime: 18 * 60 }))).toBe('Saved. Your plan stays the same.')
  })

  test('an uploaded plan sets its own numbers: only what he burns can move, and with nothing moving the toast says so', () => {
    const a = uploadedPlan()
    expect(moves(a, { weight: 92, workday: 'feet' }).map(m => m.key)).toEqual(['burn'])
    expect(moves(a, { gymTime: 18 * 60 })).toEqual([])
    expect(savedToast(a, applyAnswers(a, { gymTime: 18 * 60 }))).toBe('Saved. Your uploaded plan sets these numbers.')
    expect(savedToast(a, applyAnswers(a, { weight: 92 }))).toMatch(/^Plan updated\. You burn about [\d,]+ calories a day\.$/)
  })

  test('after a move, the toast names the main number', () => {
    const a = madePlan()
    const b = applyAnswers(a, { weight: 92 })
    expect(savedToast(a, b)).toBe(`Plan updated. ${planNumbers(b).calories.toLocaleString('en-IN')} calories a day.`)
  })

  test('calories he set himself stay put, so only what does move asks', () => {
    const a = { ...madePlan(), myCalories: 1625 }
    const b = applyAnswers(a, { weight: 92 })
    expect(b.myCalories).toBe(1625)
    expect(moves(a, { weight: 92 }).map(m => m.key)).not.toContain('calories')
  })

  test("training days move the week, and a made plan's calories with them", () => {
    const a = madePlan()
    const b = applyAnswers(a, withTrainingDays(a, ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']))
    expect(planNumbers(b).workouts).toBe(6)
    expect(confirmRows(a, b).find(x => x.label === 'Workouts')?.value).toBe('4 a week → 6 a week')
  })

  test('goal weight: kilos to go when losing, to gain when building', () => {
    expect(kgLeft('lose', 75, 84)).toBe('9 kg to go')
    expect(kgLeft('muscle', 70, 66)).toBe('4 kg to gain')
    expect(kgLeft('lose', 75, 74.5)).toBeNull()
  })
})

describe('drift notice', () => {
  test('under 2 kg away: nothing', () => {
    expect(drift(84, 82.1)).toBeNull()
    expect(drift(84, 85.9)).toBeNull()
    expect(drift(84, null)).toBeNull()
  })
  test('2 kg or more: lighter or heavier, with both numbers', () => {
    expect(drift(84, 82)).toEqual({ title: "You're 2 kg lighter than your plan", line: 'Plan uses 84 kg. Weigh-ins say 82.', kg: 82 })
    expect(drift(84, 86.4)?.title).toBe("You're 2.4 kg heavier than your plan")
  })
})

describe('unsaved changes before sign-out', () => {
  const DEV = 'phone-a'
  const base = (): Journal => ({ start: '2026-12-01', joined: '2026-12-01', days: {} })
  const meal = (j: Journal, id: string, at: number) =>
    stampJournal(j, withDay(j, '2026-12-17', d => ({ ...d, meals: { ...d.meals, [id]: { status: 'done' as const, at: 600 } } })), at)

  test('everything sent: nothing waiting', () => {
    const j = meal(base(), 'm0', 1000)
    expect(unsavedCount(j, markOf(j, DEV), DEV, false)).toBe(0)
  })

  test('log entries made after the last sync count, one each', () => {
    const synced = meal(base(), 'm0', 1000)
    const mark = markOf(synced, DEV)
    const j = meal(meal(synced, 'm1', 2000), 'm2', 3000)
    expect(unsavedCount(j, mark, DEV, false)).toBe(2)
  })

  test('water added on this phone since the sync counts', () => {
    const synced = base()
    const mark = markOf(synced, DEV)
    const j = { ...synced, days: { '2026-12-17': { ...emptyDay(), waterMl: 500, waterMlBy: { [DEV]: [500, 0] as [number, number] } } } }
    expect(unsavedCount(j, mark, DEV, false)).toBe(1)
  })

  test('setup answers not yet sent count as one', () => {
    const j = meal(base(), 'm0', 1000)
    expect(unsavedCount(j, markOf(j, DEV), DEV, true)).toBe(1)
  })

  test('both together add up', () => {
    const synced = meal(base(), 'm0', 1000)
    const mark = markOf(synced, DEV)
    expect(unsavedCount(meal(synced, 'm1', 2000), mark, DEV, true)).toBe(2)
  })

  test('signing out right after a change: the sends go through, so no warning', async () => {
    let j = meal(base(), 'm0', 1000)
    let mark = markOf(j, DEV)
    j = meal(j, 'm1', Date.now())   // saved a moment ago, not synced yet
    let setupUnsent = true
    const n = await saveBeforeSignOut(
      [async () => { setupUnsent = false }, async () => { mark = markOf(j, DEV) }],
      () => unsavedCount(j, mark, DEV, setupUnsent),
    )
    expect(n).toBe(0)
  })

  test('signing out offline right after a change: the sends fail, so the warning counts what would be lost', async () => {
    let j = meal(base(), 'm0', 1000)
    const mark = markOf(j, DEV)
    j = meal(j, 'm1', Date.now())
    const n = await saveBeforeSignOut([async () => false, async () => false], () => unsavedCount(j, mark, DEV, true))
    expect(n).toBe(2)
  })

  test('a send that hangs is given 5 seconds, then the warning', async () => {
    vi.useFakeTimers()
    try {
      const j = meal(base(), 'm0', 1000)
      const done = saveBeforeSignOut([() => new Promise(() => {})], () => unsavedCount(j, null, DEV, false))
      await vi.advanceTimersByTimeAsync(5000)
      expect(await done).toBe(1)
    } finally { vi.useRealTimers() }
  })
})

/* ---------- Pace on the You page ---------- */

describe('a new pace', () => {
  const TODAY = '2026-12-19'
  const YESTERDAY = '2026-12-18'
  const meal = (name: string, kcal: number) =>
    ({ name, anchor: 'unknown' as const, time: '13:00', items: [`${name} as planned`], calories: [kcal, kcal] as [number, number], estimated: false, soft: false, options: [] })
  const WEEK = [
    { day: 'mon' as const, focus: 'Push', rest: false }, { day: 'tue' as const, rest: true }, { day: 'wed' as const, focus: 'Pull', rest: false },
    { day: 'thu' as const, rest: true }, { day: 'fri' as const, focus: 'Legs', rest: false }, { day: 'sat' as const, rest: true }, { day: 'sun' as const, rest: true },
  ]
  /** A made plan for losing fat, the app picking the date, at Steady: its meals, its week, a start and goal weight */
  const pacedPlan = (more: Partial<Answers> = {}): Answers => {
    const a = madePlan({
      dateMode: 'pick', byDate: '2027-04-15', pace: 'steady', startKg: 86, target: 76, myWorkoutDays: 3, waist: 100, height: 175,
      planDetail: { meals: [meal('Old lunch', 700), meal('Old dinner', 800)], rules: ['old rule'], workout: WEEK },
      ...more,
    })
    return { ...a, planLog: [entryOf(a, '')] }
  }
  /** The plan maker, answering with new meals, and a different week, protein and day count that must not be taken */
  const made: ReadPlanResult = {
    notAPlan: false, estimated: false, summary: 'Made again',
    meals: [meal('New lunch', 600), meal('New dinner', 700)], rules: ['new rule'],
    workout: WEEKDAYS.map(day => ({ day, focus: 'Everything', rest: false })), protein: 999, workoutDays: 7,
  }
  const make = vi.fn(async () => made)

  test('makes the plan again, and moves only the calories, the meals and (losing fat, app picking) the finish date', async () => {
    const a = pacedPlan()
    const b = await remakeForPace(a, 'hard', TODAY, make)
    // What moves
    expect(b.pace).toBe('hard')
    expect(b.myCalories).toBe(makeTargets({ ...a, pace: 'hard' }).calories)
    expect(b.myCalories).toBeLessThan(a.myCalories!)
    expect(b.planDetail!.meals.map(m => m.name)).toEqual(['New lunch', 'New dinner'])
    expect(b.planDetail!.rules).toEqual(['new rule'])
    // Sooner than the same plan at Steady would finish
    expect(b.byDate!).not.toBe(a.byDate)
    expect(b.byDate! < paceAnswers(a, 'steady', TODAY).byDate!).toBe(true)
    expect(make).toHaveBeenCalledWith(expect.objectContaining({ pace: 'hard', myCalories: b.myCalories }))
    // What must not
    const n0 = planNumbers(a), n1 = planNumbers(b)
    expect(n1.burn).toBe(n0.burn)
    expect(n1.protein).toBe(n0.protein)
    expect(n1.waterMl).toBe(n0.waterMl)
    expect(n1.workouts).toBe(n0.workouts)
    expect(b.planDetail!.workout).toEqual(WEEK)
    expect(b.myProtein).toBe(a.myProtein)
    expect(b.myWorkoutDays).toBe(a.myWorkoutDays)
    expect(b.startKg).toBe(86)
    expect(b.target).toBe(76)
  })

  test('a fixed date never moves; a muscle goal keeps its end date', async () => {
    const fixed = pacedPlan({ dateMode: 'fixed', byDate: '2027-03-14' })
    expect((await remakeForPace(fixed, 'easy', TODAY, make)).byDate).toBe('2027-03-14')
    const muscle = pacedPlan({ goal: 'muscle', byDate: '2027-03-13', target: 90 })
    const b = await remakeForPace(muscle, 'easy', TODAY, make)
    expect(b.byDate).toBe('2027-03-13')
    expect(b.target).toBe(90)
  })

  test('every past day keeps its numbers; the new calories count from today', async () => {
    const a = pacedPlan()
    const b = withPlanEntry(a, await remakeForPace(a, 'hard', TODAY, make), TODAY)
    expect(b.planLog!.map(e => e.from)).toEqual(['', TODAY])
    expect(coachOn(b, coachOf(b), YESTERDAY).target).toBe(coachOf(a).target)
    expect(coachOn(b, coachOf(b), TODAY).target).toBe(coachOf(b).target)
    expect(coachOf(b).target).not.toBe(coachOf(a).target)
  })

  test('the confirm sheet: calories, meals, and the finish', () => {
    const a = pacedPlan()
    const pick = paceConfirmRows(a, paceAnswers(a, 'hard', TODAY), TODAY)
    expect(pick.map(r => r.label)).toEqual(['Daily calories', 'Meals', 'Finish date', 'Goal'])
    expect(pick[1].value).toBe(`Made again to fit ${paceAnswers(a, 'hard', TODAY).myCalories!.toLocaleString('en-IN')} cal`)
    expect(pick[2].value).toMatch(/^(early|mid|late) [A-Z][a-z]+ → (early|mid|late) [A-Z][a-z]+$/)
    expect(pick[3].value).toMatch(/^Stays \d+ kg$/)
    const fixed = pacedPlan({ dateMode: 'fixed', byDate: '2027-03-14' })
    const rows = paceConfirmRows(fixed, paceAnswers(fixed, 'hard', TODAY), TODAY)
    expect(rows[2].label).toBe('By 14 March')
    expect(rows[2].value).toMatch(/ → /)
    expect(rows[2].value).not.toMatch(/[–-]/)
    expect(confirmLine(paceAnswers(a, 'hard', TODAY), 'pace')).toBe('Your pace changes to Hard. This is what moves from today.')
  })

  test('replaces calories he set himself', () => {
    const a = pacedPlan({ myCalories: 2400 })
    expect(paceAnswers(a, 'easy', TODAY).myCalories).toBe(makeTargets({ ...a, pace: 'easy' }).calories)
  })

  test('Cancel, or the same pace again, changes nothing', () => {
    const a = pacedPlan()
    const before = JSON.stringify(a)
    expect(samePace(a, 'steady')).toBe(true)
    expect(samePace(a, undefined)).toBe(true)
    expect(samePace(a, 'hard')).toBe(false)
    paceAnswers(a, 'hard', TODAY)
    paceConfirmRows(a, paceAnswers(a, 'hard', TODAY), TODAY)
    expect(JSON.stringify(a)).toBe(before)
  })

  test('a remake that fails keeps the old plan', async () => {
    const a = pacedPlan()
    const before = JSON.stringify(a)
    await expect(remakeForPace(a, 'hard', TODAY, async () => { throw new Error('busy') })).rejects.toThrow('busy')
    expect(JSON.stringify(a)).toBe(before)
  })
})

describe('the Pace row and sheet', () => {
  test('a made plan shows its pace; an older one with none on record shows "Not set", and any pick is a change', () => {
    expect(rowValue(madePlan({ pace: 'hard' }), 'pace')).toEqual({ text: 'Hard' })
    const older = madePlan({ goal: 'muscle' })
    expect(rowValue(older, 'pace')).toEqual({ text: 'Not set', hint: true })
    expect(samePace(older, 'steady')).toBe(false)
  })

  test('an uploaded plan gets the read-only sheet, with its line and no tiles', () => {
    const up = uploadedPlan({ dateMode: 'pick' })
    expect(rowValue(up, 'pace')).toEqual({ text: "Your plan's pace" })
    expect(paceSheetKind(up)).toBe('plan')
    expect(PACE_LINE.plan).toBe("Your plan's calories set this pace. To change it, upload a new plan with different calories.")
  })

  test('every pace on the safe floor: read-only, with its own line', () => {
    const low = madePlan({ sex: 'female', age: 55, height: 150, weight: 52, steps: 'low', myWorkoutDays: 0 })
    expect(paceSheetKind(low)).toBe('lowest')
    expect(PACE_LINE.lowest).toBe("Your calories are already at the lowest we'll safely go.")
    expect(paceSheetKind(madePlan())).toBe('pick')
  })

  test('hidden for Stay fit and the no-cut health answers', () => {
    expect(applies(madePlan(), 'pace')).toBe(true)
    expect(applies(madePlan({ goal: 'steady' }), 'pace')).toBe(false)
    expect(applies(madePlan({ health: ['pregnant'] }), 'pace')).toBe(false)
    expect(GROUPS[0].rows).toEqual(['goal', 'target', 'pace', 'date'])
  })

  test('a new goal that doesn\'t offer his pace resets it to Steady', () => {
    expect(applyAnswers(madePlan({ pace: 'hard' }), { goal: 'muscle' }).pace).toBe('steady')
    expect(applyAnswers(madePlan({ pace: 'easy' }), { goal: 'recomp' }).pace).toBe('easy')
    expect(applyAnswers(madePlan({ pace: 'hard' }), { weight: 80 }).pace).toBe('hard')
  })
})

describe('feedback', () => {
  test('only offline is it about the internet', () => {
    expect(feedbackError(false)).toBe("Couldn't send. Check your internet.")
    expect(feedbackError(true)).toBe("Couldn't send. Try again in a minute.")
  })
})

/* ---------- Meals that follow the calories ---------- */

describe('meals follow the calories', () => {
  const TODAY = '2026-12-19'
  const meal = (name: string, kcal: number) =>
    ({ name, anchor: 'unknown' as const, time: '13:00', items: [`${name} as planned`], calories: [kcal, kcal] as [number, number], estimated: false, soft: false, options: [] })
  const WEEK = [
    { day: 'mon' as const, focus: 'Push', rest: false }, { day: 'tue' as const, rest: true }, { day: 'wed' as const, focus: 'Pull', rest: false },
    { day: 'thu' as const, rest: true }, { day: 'fri' as const, focus: 'Legs', rest: false }, { day: 'sat' as const, rest: true }, { day: 'sun' as const, rest: true },
  ]
  /** A made plan whose two meals add up to exactly its daily calories */
  const fitted = (more: Partial<Answers> = {}): Answers => {
    const a = madePlan({ myWorkoutDays: 3, planDetail: { meals: [], rules: [], workout: WEEK }, ...more })
    const half = a.myCalories! / 2
    return { ...a, planDetail: { meals: [meal('Lunch', half), meal('Dinner', half)], rules: ['old rule'], workout: WEEK } }
  }
  const made: ReadPlanResult = {
    notAPlan: false, estimated: false, summary: 'Made again',
    meals: [meal('New lunch', 900), meal('New dinner', 900)], rules: ['new rule'],
    workout: WEEKDAYS.map(day => ({ day, focus: 'Everything', rest: false })), protein: 999, workoutDays: 7,
  }

  test("the meals' total is what the day counts", () => {
    const a = fitted()
    expect(mealsTotal(a, TODAY)).toBe(a.myCalories)
    expect(mealsFit(a, TODAY)).toBe(true)
  })

  test('calories moved more than 100 from the meals: made again, and only the meals change', async () => {
    const a = fitted()
    const next = applyAnswers(a, { workday: 'feet', steps: 'lots' })
    expect(Math.abs(next.myCalories! - mealsTotal(next, TODAY))).toBeGreaterThan(100)
    expect(remakeNeeded(a, next, TODAY)).toBe(true)
    expect(confirmRows(a, next, TODAY)).toContainEqual({ label: 'Meals', value: `Made again to fit ${next.myCalories!.toLocaleString('en-IN')} cal` })
    const b = await remakeFor(next, async () => made)
    expect(b.planDetail!.meals.map(m => m.name)).toEqual(['New lunch', 'New dinner'])
    expect(b.planDetail!.rules).toEqual(['new rule'])
    // Nothing else moves past what the change itself moved
    const n0 = planNumbers(next), n1 = planNumbers(b)
    expect(n1).toEqual(n0)
    expect(b.planDetail!.workout).toEqual(WEEK)
    for (const k of ['myCalories', 'myProtein', 'myWorkoutDays', 'startKg', 'target', 'byDate', 'weight'] as const) expect(b[k]).toEqual(next[k])
  })

  test('100 or less: the meals stay, and the row says they still fit', () => {
    const a = fitted()
    // A plan whose calories move by 50: still within 100 of the meals
    const next = { ...applyAnswers(a, { gymTime: 18 * 60 }), myCalories: a.myCalories! + 50 }
    expect(remakeNeeded(a, next, TODAY)).toBe(false)
    expect(confirmRows(a, next, TODAY)).toContainEqual({ label: 'Meals', value: 'Stay as they are (they still fit)' })
    // ...and never "Stay as they are" when they don't fit
    const far = { ...next, myCalories: a.myCalories! + 300 }
    expect(confirmRows(a, far, TODAY).find(r => r.label === 'Meals')?.value).toMatch(/^Made again to fit /)
  })

  test('a remake that fails keeps the old plan', async () => {
    const a = fitted()
    const next = applyAnswers(a, { workday: 'feet', steps: 'lots' })
    const before = JSON.stringify(a)
    await expect(remakeFor(next, async () => { throw new Error('busy') })).rejects.toThrow('busy')
    expect(JSON.stringify(a)).toBe(before)
  })

  test('uploaded plans never remake', () => {
    const up = uploadedPlan({ planDetail: { meals: [meal('Lunch', 500), meal('Dinner', 500)], rules: [], workout: WEEK } })
    const next = { ...up, myCalories: 2600 }
    expect(mealsFit(next, TODAY)).toBe(true)
    expect(remakeNeeded(up, next, TODAY)).toBe(false)
    expect(confirmRows(up, next, TODAY).some(r => r.label === 'Meals')).toBe(false)
  })

  test("setup's plan check: a chosen number more than 100 from the meals makes them again; within 100 they stay", () => {
    const a = fitted()
    expect(mealsFit({ ...a, myCalories: a.myCalories! - 100 }, TODAY)).toBe(true)
    expect(mealsFit({ ...a, myCalories: a.myCalories! - 150 }, TODAY)).toBe(false)
    expect(mealsFit({ ...a, myCalories: a.myCalories! + 101 }, TODAY)).toBe(false)
  })
})
