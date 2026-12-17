/* The You page: what a change does to the plan, the drift notice, and what's still only on this phone before sign-out. */
import { describe, expect, test } from 'vitest'
import { defaultAnswers, type Answers } from '../onboarding/answers'
import { makeTargets } from '../lib/makePlan'
import { stampJournal } from './merge'
import { emptyDay, withDay, type Journal } from './log'
import { applyAnswers, drift, effects, kgLeft, markOf, planNumbers, unsavedCount, withTrainingDays } from './you'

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
const change = (a: Answers, patch: Partial<Answers>, nowKg = a.weight) => effects(a, applyAnswers(a, patch), nowKg)
const row = (r: ReturnType<typeof effects>, label: string) => r.rows.find(x => x.label === label)?.value

describe('what this changes', () => {
  test('a made plan follows a new weight: calories and water move, and only those that move are listed', () => {
    const a = madePlan()
    const b = applyAnswers(a, { weight: 92 })
    const r = effects(a, b, 92)
    expect(b.myCalories).toBe(makeTargets(b).calories)
    expect(row(r, 'Daily calories')).toBe(`${planNumbers(a).calories.toLocaleString('en-IN')} → ${planNumbers(b).calories.toLocaleString('en-IN')}`)
    expect(row(r, 'Water')).toBe('3 L → 3.25 L')
    expect(row(r, 'Workouts')).toBeUndefined()
    expect(r.none).toBeNull()
  })

  test('the finish date is always there, and stays unless that is what he edited', () => {
    const a = madePlan()
    expect(row(change(a, { weight: 92 }), 'Finish date')).toBe('Stays 14 March')
    expect(row(change(a, { byDate: '2027-04-02' }), 'Finish date')).toBe('14 March → 2 April')
    expect(change(a, { byDate: '2027-04-02' }).none).toBe('Your plan numbers stay the same.')
  })

  test('nothing moves: the plan numbers stay the same', () => {
    const r = change(madePlan(), { gymTime: 18 * 60 })
    expect(r.rows.map(x => x.label)).toEqual(['Finish date'])
    expect(r.none).toBe('Your plan numbers stay the same.')
  })

  test('an uploaded plan sets its own numbers: a new weight moves none of them', () => {
    const a = uploadedPlan()
    const r = change(a, { weight: 92, workday: 'feet' })
    expect(r.rows.map(x => x.label)).toEqual(['Finish date'])
    expect(r.none).toBe('Your uploaded plan sets these numbers.')
  })

  test('calories he set himself stay, and say so', () => {
    const a = { ...madePlan(), myCalories: 1625 }
    const b = applyAnswers(a, { weight: 92 })
    expect(b.myCalories).toBe(1625)
    expect(row(effects(a, b, 92), 'Daily calories')).toBe('Stays 1,625, your own number')
  })

  test('training days move the week, and a made plan\'s calories with them', () => {
    const a = madePlan()
    const b = applyAnswers(a, withTrainingDays(a, ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']))
    expect(planNumbers(b).workouts).toBe(6)
    expect(row(effects(a, b, 84), 'Workouts')).toBe('4 → 6 a week')
  })

  test('a new goal on a made plan keeps the meals', () => {
    expect(row(change(madePlan(), { goal: 'steady' }), 'Meals')).toBe('Stay as they are')
  })

  test('goal weight: kilos to go when losing, to gain when building', () => {
    expect(row(change(madePlan(), { target: 75 }, 84), 'Journey')).toBe('9 kg to go')
    expect(row(change(madePlan({ goal: 'muscle' }), { target: 70 }, 66), 'Journey')).toBe('4 kg to gain')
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
})
