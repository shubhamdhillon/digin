/* The weekly weigh-in: one weight per date, two phones, the card, the trend, and the finish date from real weight. */
import { afterEach, describe, expect, test, vi } from 'vitest'
import { defaultAnswers, type Answers } from '../onboarding/answers'
import { mergeJournal, stampJournal } from './merge'
import { addDays, type Journal } from './log'
import { evalJourney, makeCtx } from './score'
import { readKg, trendOf, weighCard, weeklyWeights, weightVerdict, withWeight } from './weight'

const START = '2026-11-02'   // a Monday: week 1
const week = (n: number, day = 0) => addDays(START, (n - 1) * 7 + day)   // week n's Monday, plus days
const base = (): Journal => ({ start: START, joined: START, days: {} })
/** Weights on the Mondays of weeks 1, 2, 3… */
const weekly = (kgs: number[], j = base()) => kgs.reduce((acc, kg, i) => withWeight(acc, week(i + 1), kg), j)
const loser = (more: Partial<Answers> = {}): Answers => ({ ...defaultAnswers, goal: 'lose', weight: 90, target: 80, weighIn: 'mon', ...more })
/** The verdict on a day in a given week */
const verdictOn = (j: Journal, today: string, a = loser()) => evalJourney(makeCtx(a, j, today, 9 * 60))

function phone(id: string) {
  const m = new Map<string, string>([['digin.device', id]])
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } }
}
const on = <T,>(p: ReturnType<typeof phone>, fn: () => T): T => { vi.stubGlobal('localStorage', p); try { return fn() } finally { vi.unstubAllGlobals() } }
afterEach(() => vi.unstubAllGlobals())

describe('saving a weight', () => {
  test('one weight per date: a later entry that day replaces it', () => {
    let j = withWeight(base(), week(1), 90.2)
    j = withWeight(j, week(1), 89.8)
    expect(Object.keys(j.weights!)).toEqual([week(1)])
    expect(j.weights![week(1)].kg).toBe(89.8)
  })

  test('only 30 to 250 kg, one decimal at most; a comma works as the point', () => {
    expect(readKg('82.4')).toBe(82.4)
    expect(readKg('82,4')).toBe(82.4)
    expect(readKg('82')).toBe(82)
    expect(readKg('82.45')).toBeNull()
    expect(readKg('29.9')).toBeNull()
    expect(readKg('250.1')).toBeNull()
    expect(readKg('')).toBeNull()
  })
})

describe('two phones', () => {
  const A = phone('a'), B = phone('b')
  test('weights on different dates are both kept; the same date keeps the newest', () => {
    const start = base()
    const a = on(A, () => stampJournal(start, withWeight(start, week(1), 90), 1000))
    const b = on(B, () => stampJournal(start, withWeight(withWeight(start, week(1), 89.6), week(2), 89.1), 2000))
    for (const m of [mergeJournal(a, b), mergeJournal(b, a)]) {
      expect(m.weights![week(1)].kg).toBe(89.6)
      expect(m.weights![week(2)].kg).toBe(89.1)
    }
  })
})

describe('the weigh-in card', () => {
  test('on the weigh-in day, until a weight is saved', () => {
    expect(weighCard(base(), week(2), 'mon')).toBe('due')
    expect(weighCard(withWeight(base(), week(2), 89), week(2), 'mon')).toBeNull()
  })

  test('a missed Monday shows once more on Tuesday, then waits for next Monday', () => {
    expect(weighCard(base(), week(2, 1), 'mon')).toBe('missed')
    expect(weighCard(withWeight(base(), week(2, 1), 89), week(2, 1), 'mon')).toBeNull()
    expect(weighCard(base(), week(2, 2), 'mon')).toBeNull()   // Wednesday
  })

  test('follows the weigh-in day from setup', () => {
    expect(weighCard(base(), week(2, 3), 'thu')).toBe('due')
    expect(weighCard(base(), week(2, 4), 'thu')).toBe('missed')
    expect(weighCard(base(), week(2), 'thu')).toBeNull()
  })
})

describe('the weekly weight', () => {
  test("the weigh-in day's, or the nearest day that week", () => {
    let j = withWeight(base(), week(1, 2), 90)     // Wednesday only
    j = withWeight(j, week(2, 0), 89.5)            // Monday
    j = withWeight(j, week(2, 4), 88)              // and Friday: Monday wins
    expect(weeklyWeights(j, 'mon').map(w => [w.key, w.kg])).toEqual([[week(1, 2), 90], [week(2), 89.5]])
  })
})

describe('the trend', () => {
  test('a steady loss reads as it is', () => {
    const t = trendOf(weekly([90, 89.5, 89, 88.5, 88]))
    expect(t.rate).toBeCloseTo(0.5)
    expect(t.now).toBeCloseTo(88)
  })

  test('ignores a single odd reading, in the middle or the latest', () => {
    const mid = trendOf(weekly([90, 89.5, 91.5, 88.5, 88]))
    expect(mid.kept).toEqual([true, true, false, true, true])
    expect(mid.rate).toBeCloseTo(0.5)
    expect(mid.now).toBeCloseTo(88)
    const last = trendOf(weekly([90, 89.5, 89, 88.5, 90.5]))
    expect(last.kept[4]).toBe(false)
    expect(last.rate).toBeCloseTo(0.5)
    expect(last.now).toBeCloseTo(88.5)
  })

  test('a real turn upwards is kept, not explained away', () => {
    const t = trendOf(weekly([90, 89.6, 89.3, 89.6, 90]))
    expect(t.kept.every(Boolean)).toBe(true)
    expect(t.rate).toBeLessThan(0)
  })
})

describe('the finish date', () => {
  test('weeks 1 and 2 never judge, even with 3 weights', () => {
    let j = withWeight(base(), week(1), 90)
    j = withWeight(j, week(1, 3), 90)
    j = withWeight(j, week(2), 90)
    j = withWeight(j, week(2, 3), 90)
    const jr = verdictOn(j, week(2, 4))
    expect(jr.source).toBe('logs')
    expect(jr.weight).toEqual({ kind: 'logs', early: true })
    expect(jr.now).not.toBeNull()
  })

  test('before 3 weekly weights, the date comes from logs', () => {
    const jr = verdictOn(weekly([90, 89.5]), week(3))
    expect(jr.source).toBe('logs')
  })

  test('from week 3 with 3 weekly weights: from the real rate and the kg left', () => {
    const j = weekly([90, 89.5, 89, 88.5])
    const jr = verdictOn(j, week(4))
    expect(jr.source).toBe('weight')
    // 8.5 kg left at 0.5 kg a week: 17 weeks from the last weigh-in
    expect(jr.now).toBe(addDays(week(4), 119))
  })

  test('never faster than 1% of the trend weight a week', () => {
    const t = trendOf(weekly([90, 88.5, 87, 85.5]))
    const v = weightVerdict(loser(), t, 4)
    // 5.5 kg left at 0.855 kg a week (1% of 85.5), not 1.5
    expect(v).toEqual({ kind: 'date', finish: addDays(week(4), Math.ceil((5.5 / 0.855) * 7)) })
  })

  test('it can move earlier as well as later than planned', () => {
    const a = loser({ byDate: addDays(START, 200) })
    const fast = verdictOn(weekly([90, 89.2, 88.4, 87.6]), week(4), a)
    expect(fast.late).toBeLessThan(0)
    const slow = verdictOn(weekly([90, 89.7, 89.4, 89.1]), week(4), a)
    expect(slow.late).toBeGreaterThan(0)
  })

  test('a flat trend for 3 weeks gives no date', () => {
    const jr = verdictOn(weekly([90, 89.5, 89.5, 89.4, 89.5]), week(5))
    expect(jr.weight.kind).toBe('flat')
    expect(jr.now).toBeNull()
  })

  test('going up gives no date either', () => {
    const jr = verdictOn(weekly([89, 89.3, 89.6, 89.9]), week(4))
    expect(jr.weight.kind).toBe('flat')
    expect(jr.now).toBeNull()
  })

  test('goal reached', () => {
    const jr = verdictOn(weekly([81, 80.5, 80, 79.6]), week(4), loser({ weight: 82 }))
    expect(jr.weight).toEqual({ kind: 'reached', target: 80 })
  })

  test('other goals keep the date from logs', () => {
    const jr = verdictOn(weekly([90, 89.5, 89, 88.5]), week(4), loser({ goal: 'muscle', target: 95 }))
    expect(jr.source).toBe('logs')
    expect(jr.weight).toEqual({ kind: 'logs', early: false })
  })
})
