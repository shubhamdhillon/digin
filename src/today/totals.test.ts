/* Honest totals: no stale number while a read runs, one moment of change, and the 8-second limit on a line. */
import { describe, expect, test } from 'vitest'
import {
  eatenLine, editLine, lineAnswer, lineShare, mealTotal, readMeal, rowsFromRead, settle, SLOW_MS, totalBusy, waitsOnLine, withKept,
  type MealView,
} from './meal'
import { keepAhead } from './useFoodQueue'
import type { ItemKcal, Journal, MealItem } from './log'

/* Test meal only: the egg line from the preview */
const egg = '4 egg whites bhurji (1 tsp oil + onion, tomato, spinach)'
const breakfast = { items: ['Toast (2 slices)', egg], kcal: 465 }
const T = 1_800_000_000_000   // when he made the change
const at = (ms: number) => T + ms

/** He changed the egg line: struck at T, his version read and back at ~175 */
function edited(versionKnown = true) {
  const { rows, version } = editLine(readMeal(breakfast).rows, 'p1', `${egg} and a handful of sweet corns`, T)
  const mine = versionKnown ? rowsFromRead(version!, { cat: 'home', kcal: 175, items: [{ name: 'Egg bhurji with corn', kcal: 175 }] })[0] : version!
  return { rows: rows.map(r => (r.id === mine.id ? mine : r)), mine }
}
const meal = (rows: MealItem[], kept?: Record<string, ItemKcal>): MealView => ({ rows: withKept(rows, kept), planKcal: 465, planOff: false })
const keptAt = (kcal: number, t: number): Record<string, ItemKcal> => ({ [egg.toLowerCase()]: { kcal, t } })

describe('no stale number', () => {
  test('his version is in but the line isn\'t: calculating, the version waits, no number', () => {
    const { rows, mine } = edited()
    const v = meal(rows)
    const t = mealTotal(v, at(2000))
    expect(t.calculating).toBeGreaterThan(0)
    expect(waitsOnLine(settle(v, at(2000)), mine, at(2000))).toBe(true)
    expect(totalBusy(v, at(2000))).toBe(true)          // the header says "Calculating"
    expect(eatenLine(t).text).toBe('Calculating calories')   // and so does the tile
  })

  test('the first second is quiet: no "Calculating" yet', () => {
    const v = meal(edited().rows)
    expect(totalBusy(v, at(500))).toBe(false)
    expect(totalBusy(v, at(1000))).toBe(true)
  })
})

describe('one moment of change', () => {
  test('the line\'s number arrives in time: the total changes once, row and header together', () => {
    const { rows, mine } = edited()
    const before = meal(rows)
    expect(mealTotal(before, at(3000))).toMatchObject({ kcal: 465, calculating: 1 })
    const after = meal(rows, keptAt(230, at(3000)))
    expect(waitsOnLine(settle(after, at(3000)), mine, at(3000))).toBe(false)
    expect(mealTotal(after, at(3000))).toMatchObject({ kcal: 465 - 230 + 175, approx: true, calculating: 0 })
  })
})

describe('the 8-second limit', () => {
  test('no number 8 seconds after his change: the line\'s share, with "~", and the total settles', () => {
    const { rows } = edited()
    const v = meal(rows)
    expect(lineShare(v)).toBe(233)
    expect(mealTotal(v, at(SLOW_MS - 1)).calculating).toBe(1)
    expect(mealTotal(v, at(SLOW_MS))).toMatchObject({ kcal: 465 - 233 + 175, approx: true, calculating: 0 })
    expect(totalBusy(v, at(SLOW_MS))).toBe(false)
  })

  test('a crossed-out line with no number: calculating, then its share', () => {
    const rows = readMeal(breakfast).rows.map(r => (r.id === 'p0' ? { ...r, struck: T } : r))
    const v = meal(rows)
    expect(mealTotal(v, at(4000))).toMatchObject({ kcal: 465, calculating: 1 })
    expect(eatenLine(mealTotal(v, at(4000))).text).toBe('Calculating calories')
    expect(mealTotal(v, at(SLOW_MS))).toMatchObject({ kcal: 465 - 233, approx: true, calculating: 0 })
    expect(eatenLine(mealTotal(v, at(SLOW_MS))).text).toBe('~232 cal')
  })

  test('his own food has no estimate: it keeps waiting past 8 seconds', () => {
    const { rows } = edited(false)
    const v = meal(rows, keptAt(230, at(1000)))
    expect(mealTotal(v, at(60_000)).calculating).toBe(1)
  })
})

describe('a settled total stays settled', () => {
  test('the real number arriving later is kept for next time, but this meal keeps its share', () => {
    const { rows } = edited()
    const settledKcal = mealTotal(meal(rows), at(SLOW_MS)).kcal
    // In a draft: kept 20 seconds after his change, too late for this meal
    expect(mealTotal(meal(rows, keptAt(230, at(20_000))), at(20_000)).kcal).toBe(settledKcal)
    // In a logged meal: the answer lands on the line's row as a share, not as the number
    const line = rows.find(r => r.id === 'p1')!
    expect(lineAnswer(line, 230, at(20_000))).toMatchObject({ share: true })
    expect(lineAnswer(line, 230, at(20_000)).kcal).toBeUndefined()
    expect(lineAnswer(line, 230, at(3000))).toMatchObject({ kcal: 230 })
    // And the number is still kept, for the next time he crosses that line out
    const j: Journal = { start: '2026-12-01', joined: '2026-12-01', days: {} }
    expect(keepAhead(j, egg, 230).itemKcal![egg.toLowerCase()].kcal).toBe(230)
  })

  test('a number kept before his change always counts (read ahead)', () => {
    const { rows } = edited()
    expect(mealTotal(meal(rows, keptAt(230, T - 60_000)), at(60_000))).toMatchObject({ kcal: 465 - 230 + 175, calculating: 0 })
  })
})
