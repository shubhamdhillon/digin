import { describe, expect, test } from 'vitest'
import { calc, calcItem, roundHalfUp, type ItemResult } from './calc.ts'
import type { Food, FoodPortion } from './types.ts'

/* Test foods only: made-up rows with the numbers from the test cases, not the food list. */
const food = (id: string, over: Partial<Food>): Food => ({
  id, name: id, name_local: null, kind: 'raw', place: 'any', per: 'g', basis: null,
  kcal: null, protein_g: null, carbs_g: null, fat_g: null, fibre_g: null, added_sugar_g: null, sat_fat_g: null,
  sodium_mg: null, alcohol_g: null, caffeine_mg: null, g_per_ml: null, processing: null,
  source: 'test', grade: 'B', checked: true, note: null, ...over,
})
const portion = (food_id: string, unit: string, amount: number, is_default = true): FoodPortion =>
  ({ food_id, unit, label: `1 ${unit} (${amount} g)`, amount, is_default, source: null, note: null })
const ok = (r: ReturnType<typeof calcItem>) => { if (!r.ok) throw new Error(r.reason); return r as ItemResult }

describe('the test cases', () => {
  test('200 g paneer at 258 kcal per 100 g = 516', () => {
    expect(ok(calcItem({ food: food('paneer', { kcal: 258 }), portions: [], amount: { g: 200 } })).numbers.kcal).toBe(516)
  })

  test('250 ml drink at 28 kcal and 7 g added sugar per 100 ml = 70 kcal and 17.5 g added sugar', () => {
    const r = ok(calcItem({ food: food('drink', { per: 'ml', kcal: 28, added_sugar_g: 7 }), portions: [], amount: { ml: 250 } }))
    expect(r.numbers.kcal).toBe(70)
    expect(r.numbers.added_sugar_g).toBe(17.5)
    expect(r.unit).toBe('ml')
  })

  test('2 slices of bread, 25 g each, at 252 = 126', () => {
    const bread = food('bread', { kcal: 252 })
    expect(ok(calcItem({ food: bread, portions: [portion('bread', 'slice', 25)], amount: { portion: 'slice', count: 2 } })).numbers.kcal).toBe(126)
  })

  test('3 packs of noodles, 67.5 g each, at 459 = 930 (one pack rounded to 310, times 3)', () => {
    const noodles = food('noodles', { kcal: 459 })
    const r = ok(calcItem({ food: noodles, portions: [portion('noodles', 'pack', 67.5)], amount: { portion: 'pack', count: 3 } }))
    expect(r.numbers.kcal).toBe(930)
    expect(r.qty).toBe(202.5)
  })

  test('1 laddu, 35 g, at 477 = 167', () => {
    expect(ok(calcItem({ food: food('laddu', { kcal: 477 }), portions: [portion('laddu', 'laddu', 35)], amount: { count: 1 } })).numbers.kcal).toBe(167)
  })

  test('omelette: 150 g egg at 135 + 99 g egg white at 45 + 5 g oil at 900 = 203 + 45 + 45 = 293', () => {
    const r = calc([
      { food: food('egg', { kcal: 135 }), portions: [], amount: { g: 150 } },
      { food: food('white', { kcal: 45 }), portions: [], amount: { g: 99 } },
      { food: food('oil', { kcal: 900 }), portions: [], amount: { g: 5 } },
    ])
    expect(r.items.map(i => (i.ok ? i.numbers.kcal : null))).toEqual([203, 45, 45])
    expect(r.total.kcal).toBe(293)
  })
})

describe('rounding', () => {
  test('half up, with floating-point noise cleared', () => {
    expect(roundHalfUp(202.5)).toBe(203)
    expect(roundHalfUp(309.825, 1)).toBe(309.8)
    expect(roundHalfUp(1.005, 2)).toBe(1.01)    // 1.00499999… in floating point
    expect(roundHalfUp(0.15, 1)).toBe(0.2)
    expect(roundHalfUp(44.55)).toBe(45)
  })

  test('grams round to one decimal per item, and the total is the sum of those', () => {
    const r = calc([
      { food: food('a', { protein_g: 13.33 }), portions: [], amount: { g: 100 } },   // 13.3
      { food: food('b', { protein_g: 13.36 }), portions: [], amount: { g: 100 } },   // 13.4
    ])
    expect(r.total.protein_g).toBe(26.7)
  })
})

describe('grams and ml', () => {
  const dal = food('dal', { kcal: 116, per: 'g', g_per_ml: 1.05 })
  const milk = food('milk', { kcal: 67, per: 'ml' })

  test('with g_per_ml filled, ml converts to grams: a 300 ml container of dal is 315 g', () => {
    const r = ok(calcItem({ food: dal, portions: [], amount: { ml: 300 } }))
    expect(r.qty).toBe(315)
    expect(r.numbers.kcal).toBe(365)   // 116 × 3.15 = 365.4
  })

  test('with g_per_ml blank, it refuses rather than assume', () => {
    const r = calcItem({ food: milk, portions: [], amount: { g: 200 } })
    expect(r.ok).toBe(false)
    expect(r.ok ? '' : r.reason).toMatch(/no weight per ml/)
  })
})

describe('unknown stays unknown', () => {
  test('a blank number is null on the item, and the total says which items it is missing', () => {
    const r = calc([
      { food: food('a', { kcal: 100, fibre_g: 2 }), portions: [], amount: { g: 100 } },
      { food: food('b', { kcal: 50 }), portions: [], amount: { g: 100 } },
    ])
    expect(r.items[1].ok && r.items[1].numbers.fibre_g).toBeNull()
    expect(r.total.fibre_g).toBe(2)
    expect(r.unknown.fibre_g).toEqual([1])
    expect(r.total.sodium_mg).toBeNull()
    expect(r.unknown.sodium_mg).toEqual([0, 1])
  })

  test('a refused item is left out of the totals and says why', () => {
    const r = calc([
      { food: food('a', { kcal: 100 }), portions: [], amount: { g: 100 } },
      { food: food('b', { kcal: 50 }), portions: [], amount: { portion: 'bowl' } },
    ])
    expect(r.total.kcal).toBe(100)
    expect(r.items[1].ok).toBe(false)
  })
})

describe('source, grade and portion', () => {
  test('each item carries its source and grade; the total carries the weakest grade', () => {
    const r = calc([
      { food: food('a', { kcal: 100, grade: 'A', source: 'IFCT 2017' }), portions: [], amount: { g: 100 } },
      { food: food('b', { kcal: 50, grade: 'D' }), portions: [], amount: { g: 100 } },
    ])
    expect(r.items[0].ok && r.items[0].source).toBe('IFCT 2017')
    expect(r.grade).toBe('D')
  })

  test('with no portion named it uses the default, and says it assumed it', () => {
    const roti = food('roti', { kcal: 300 })
    const r = ok(calcItem({ food: roti, portions: [portion('roti', 'roti', 40), portion('roti', 'big roti', 60, false)], amount: { count: 2 } }))
    expect(r.portion).toMatchObject({ unit: 'roti', amount: 40, count: 2, assumed: true })
    expect(r.numbers.kcal).toBe(240)
  })

  test('alcohol is reported like any other number', () => {
    const beer = food('beer', { per: 'ml', kcal: 43, alcohol_g: 3.9 })
    expect(ok(calcItem({ food: beer, portions: [], amount: { ml: 330 } })).numbers.alcohol_g).toBe(12.9)
  })
})
