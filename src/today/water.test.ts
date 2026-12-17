/* Water in ml: adding sizes, Remove last, the usual size, old count-based days, two phones, and the goal. */
import { afterEach, describe, expect, test, vi } from 'vitest'
import { defaultAnswers, type Answers } from '../onboarding/answers'
import { buildPlan, waterGoalMl } from '../onboarding/plan'
import { coachOf } from './plan'
import { mergeJournal, stampJournal } from './merge'
import { emptyDay, type DayLog, type Journal } from './log'
import { addedText, addWater, fixSizes, fmtLitres, noteAdd, removeWater, takeLast, usualMl, waterOf, waterText } from './water'

const DAY = '2026-12-17'
const OLD = '2026-12-10'
const base = (days: Journal['days'] = {}): Journal => ({ start: '2026-12-01', joined: '2026-12-01', days })
const dayOf = (j: Journal, key = DAY) => j.days[key] ?? emptyDay()
const withDay = (j: Journal, fn: (d: DayLog) => DayLog, key = DAY): Journal => ({ ...j, days: { ...j.days, [key]: fn(dayOf(j, key)) } })

/** A phone's own storage: its device id, and its record of what it added */
function phone(id: string) {
  const m = new Map<string, string>([['digin.device', id]])
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } }
}
/** Runs fn as if on that phone (deviceId reads localStorage) */
function on<T>(p: ReturnType<typeof phone>, fn: () => T): T {
  vi.stubGlobal('localStorage', p)
  try { return fn() } finally { vi.unstubAllGlobals() }
}
afterEach(() => vi.unstubAllGlobals())

const answers = (more: Partial<Answers> = {}): Answers => ({ ...defaultAnswers, myWaterMl: 3000, ...more })

describe('adding water', () => {
  test('a tap adds the usual size', () => {
    const coach = coachOf(answers({ container: 'sipper' }))
    expect(coach.waterUsual).toBe(750)
    const d = addWater(emptyDay(), coach.waterUsual)
    expect(waterOf(d, coach.waterUsual)).toBe(750)
  })

  test('a chip adds its own size, whatever the usual', () => {
    const d = addWater(emptyDay(), usualMl('big'))
    expect(waterOf(d, 250)).toBe(1000)
  })

  test('mixed sizes add up', () => {
    let d = emptyDay()
    for (const ml of [250, 500, 750, 1000, 250]) d = addWater(d, ml)
    expect(waterOf(d, 250)).toBe(2750)
    expect(waterText(waterOf(d, 250), 3000)).toBe('2.75 of 3 L')
  })
})

describe('remove last', () => {
  test('takes away the most recent add made on this phone, then the one before', () => {
    const p = phone('a')
    let d = emptyDay()
    for (const ml of [250, 1000]) { d = addWater(d, ml); noteAdd(DAY, ml, p) }
    d = removeWater(d, takeLast(DAY, 250, p), 250)
    expect(waterOf(d, 250)).toBe(250)
    d = removeWater(d, takeLast(DAY, 250, p), 250)
    expect(waterOf(d, 250)).toBe(0)
  })

  test('with nothing recorded on this phone (an old log, or another phone), it takes one usual size', () => {
    const p = phone('a')
    const d = addWater(emptyDay(), 1500)
    expect(takeLast(DAY, 500, p)).toBe(500)
    expect(waterOf(removeWater(d, 500, 500), 500)).toBe(1000)
  })

  test("yesterday's record doesn't count today", () => {
    const p = phone('a')
    noteAdd('2026-12-16', 1000, p)
    expect(takeLast(DAY, 250, p)).toBe(250)
  })

  test('never below zero', () => {
    const d = addWater(emptyDay(), 250)
    expect(waterOf(removeWater(d, 1000, 250), 250)).toBe(0)
  })
})

describe('a size chip', () => {
  test('that is a new size: adds it once, and the toast says it is now the usual', () => {
    expect(addedText(750, 1750, 3000, true)).toBe('Added 750 ml. A tap now adds 750 ml.')
    expect(addedText(1000, 2000, 3000, true)).toBe('Added 1 L. A tap now adds 1 L.')
  })

  test('that is already the usual: the toast is just the total', () => {
    expect(addedText(250, 1500, 3000, false)).toBe('1.5 of 3 L')
  })

  test('after it becomes the usual, a tap adds that size', () => {
    const coach = coachOf(answers({ container: 'big' }))
    expect(coach.waterUsual).toBe(1000)
  })
})

describe('changing the usual size', () => {
  test("doesn't change today's total", () => {
    let d = emptyDay()
    for (const ml of [250, 250, 750]) d = addWater(d, ml)
    const before = waterOf(d, coachOf(answers({ container: 'glass' })).waterUsual)
    const after = waterOf(d, coachOf(answers({ container: 'big' })).waterUsual)
    expect(before).toBe(1250)
    expect(after).toBe(1250)
  })

  test("doesn't move the goal", () => {
    expect(coachOf(answers({ container: 'glass' })).waterGoal).toBe(3000)
    expect(coachOf(answers({ container: 'sipper' })).waterGoal).toBe(3000)
  })

  test("doesn't change an old day: its size is written first", () => {
    const j = base({ [OLD]: { ...emptyDay(), water: 6 } })   // six glasses, from before
    const fixed = fixSizes(j, 250)!
    expect(fixed.days[OLD].waterSize).toBe(250)
    expect(waterOf(fixed.days[OLD], 1000)).toBe(1500)   // read with the new usual: still 1.5 L
    expect(fixSizes(fixed, 1000)).toBeNull()             // never written again
  })
})

describe('old count-based days', () => {
  test('read at the size that was the usual', () => {
    const d: DayLog = { ...emptyDay(), water: 4, waterSize: 500 }
    expect(waterOf(d, 250)).toBe(2000)
  })

  test('an old count and new ml on the same day add up, and Remove last works across both', () => {
    let d: DayLog = { ...emptyDay(), water: 2, waterSize: 750 }
    d = addWater(d, 250)
    expect(waterOf(d, 750)).toBe(1750)
    d = removeWater(d, 750, 750)
    expect(waterOf(d, 750)).toBe(1000)
  })
})

describe('two phones', () => {
  const A = phone('phone-a'), B = phone('phone-b')
  const shared = () => on(A, () => stampJournal(base(), withDay(base(), d => addWater(d, 500)), 1000))

  test('adds on both phones add up', () => {
    const start = shared()
    const a = on(A, () => stampJournal(start, withDay(start, d => addWater(d, 250)), 2000))
    const b = on(B, () => stampJournal(start, withDay(start, d => addWater(d, 1000)), 2100))
    const ab = mergeJournal(a, b), ba = mergeJournal(b, a)
    expect(waterOf(dayOf(ab), 250)).toBe(1750)
    expect(waterOf(dayOf(ba), 250)).toBe(1750)
    // Merging again changes nothing
    expect(waterOf(dayOf(mergeJournal(ab, b)), 250)).toBe(1750)
  })

  test('one adds while the other takes away', () => {
    const start = shared()
    const a = on(A, () => stampJournal(start, withDay(start, d => addWater(d, 750)), 2000))
    const b = on(B, () => stampJournal(start, withDay(start, d => removeWater(d, 500, 250)), 2100))
    expect(waterOf(dayOf(mergeJournal(a, b)), 250)).toBe(750)
  })

  test('a phone still on the old version adds counts; they read at the day\'s size', () => {
    const start = on(A, () => stampJournal(base(), withDay(base(), d => ({ ...addWater(d, 500), waterSize: 250 })), 1000))
    const a = on(A, () => stampJournal(start, withDay(start, d => addWater(d, 1000)), 2000))
    const old = on(B, () => stampJournal(start, withDay(start, d => ({ ...d, water: d.water + 2 })), 2100))
    expect(waterOf(dayOf(mergeJournal(a, old)), 250)).toBe(2000)   // 500 + 1000 + 2 × 250
  })

  test("two phones wrote different sizes for the same old day: the smaller wins, both ways", () => {
    const old = base({ [OLD]: { ...emptyDay(), water: 4 } })
    const a = on(A, () => stampJournal(old, fixSizes(old, 250)!, 2000))
    const b = on(B, () => stampJournal(old, fixSizes(old, 500)!, 2100))
    expect(mergeJournal(a, b).days[OLD].waterSize).toBe(250)
    expect(mergeJournal(b, a).days[OLD].waterSize).toBe(250)
  })
})

describe('the goal', () => {
  test("the plan's own amount, to the nearest 250 ml", () => {
    expect(waterGoalMl(2000)).toBe(2000)
    expect(waterGoalMl(2380)).toBe(2500)
    expect(waterGoalMl(2100)).toBe(2000)
  })

  test("setup's summary shows the same goal: litres first, the count as a guide", () => {
    const a = answers({ myWaterMl: 2000, container: 'sipper', path: 'own' })
    const plan = buildPlan(a)
    const line = plan.lines.find(l => l.key === 'water')!
    expect(plan.waterMl).toBe(coachOf(a).waterGoal)
    expect(line.value).toBe('2 L a day')
    expect(line.reason).toBe('About 3 bottles.')
  })

  test('litres, no trailing zeros', () => {
    expect([250, 500, 750, 1000, 1250, 1500, 3000].map(fmtLitres)).toEqual(['0.25', '0.5', '0.75', '1', '1.25', '1.5', '3'])
  })
})
