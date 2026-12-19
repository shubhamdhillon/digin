/* The You page: what a change does to the plan, the drift notice, and what's still only on this phone before sign-out. */
import { describe, expect, test, vi } from 'vitest'
import { defaultAnswers, type Answers } from '../onboarding/answers'
import { makeTargets } from '../lib/makePlan'
import { stampJournal } from './merge'
import { emptyDay, withDay, type Journal } from './log'
import {
  applyAnswers, confirmLine, confirmRows, drift, kgLeft, markOf, planMoves, planNumbers, savedToast, saveBeforeSignOut, unsavedCount, withTrainingDays,
} from './you'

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
    expect(rowOf(a, { weight: 92 }, 'Meals')).toBe('Stay as they are')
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
