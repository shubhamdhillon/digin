/* The quick, calm meal sheet: reading ahead, remembering, amounts, suggestions, the steady total, and undo. */
import { describe, expect, test } from 'vitest'
import { countOf, foodKey, portionNote, withCount } from './amount'
import { lookup, remember, suggest, used, lessonOf } from './foods'
import {
  amountOf, editLine, inPlace, linkStruck, mealTotal, readMeal, removeRow, restoreRow, rowAmount, rowsFromRead, setAmount, settle, withKept,
  type MealView,
} from './meal'
import { aheadList, keepAhead } from './useFoodQueue'
import { mergeJournal } from './merge'
import type { Journal, MealItem } from './log'

const empty = (): Journal => ({ start: '2026-12-01', joined: '2026-12-01', days: {} })
/* Test meal only */
const breakfast = { items: ['3 whole eggs', 'Toast (2 slices)', 'Milk (250-300 ml)'], kcal: 500 }
const view = (rows = readMeal(breakfast).rows): MealView => ({ rows, planKcal: 500, planOff: false })
const total = (v: MealView, j: Journal = empty()) => mealTotal({ ...v, rows: withKept(v.rows, j.itemKcal) })

describe('plan lines read ahead', () => {
  test('lines with no number are read ahead, each once, today first; then striking one needs no read', () => {
    const lines = ['3 whole eggs', 'Toast (2 slices)', 'toast  (2 SLICES)', 'Milk (250-300 ml)']
    expect(aheadList(empty(), lines, new Set())).toEqual(['3 whole eggs', 'Toast (2 slices)', 'Milk (250-300 ml)'])
    let j = empty()
    j = keepAhead(j, '3 whole eggs', 210)
    j = keepAhead(j, 'Toast (2 slices)', 150)
    expect(aheadList(j, lines, new Set())).toEqual(['Milk (250-300 ml)'])
    expect(j.itemKcal!['3 whole eggs']).toMatchObject({ kcal: 210, from: 'reader' })
    expect(j.itemKcal!['3 whole eggs'].reader).toBeTruthy()
    // He crosses out the toast: the number is there at once, nothing new to read
    const v = view(readMeal(breakfast).rows.map(r => (r.id === 'p1' ? { ...r, struck: 1 } : r)))
    const linked = linkStruck(j, v)
    expect(linked.j).toBe(j)
    expect(linked.rows.find(r => r.id === 'p1')).toMatchObject({ kcal: 150 })
    expect(linked.rows.some(r => r.pending)).toBe(false)
    expect(total(v, j)).toMatchObject({ kcal: 350, calculating: 0 })
  })

  test('a line crossed out while its read-ahead is under way takes that answer', () => {
    const v = view(readMeal(breakfast).rows.map(r => (r.id === 'p1' ? { ...r, struck: 1 } : r)))
    const linked = linkStruck(empty(), v)   // starts its own read
    const j = { ...linked.j, days: { '2026-12-17': { meals: { m0: { status: 'done' as const, at: 500, planKcal: 500, rows: linked.rows } }, water: 0, extras: [], walks: [] } } }
    const done = keepAhead(j, 'Toast (2 slices)', 150)
    expect(done.itemKcal!['toast (2 slices)']).toMatchObject({ kcal: 150 })
    expect(done.itemKcal!['toast (2 slices)'].pending).toBeUndefined()
    expect(done.days['2026-12-17'].meals.m0.rows!.find(r => r.id === 'p1')).toMatchObject({ kcal: 150 })
  })
})

describe('the same words, remembered', () => {
  test('typed twice: the second time comes straight from memory, with no read', () => {
    expect(lookup(empty(), 'Besan chilla')).toBeNull()
    const read = rowsFromRead({ id: 'a', text: 'Besan chilla', pending: { id: 'x', since: 0 } }, { cat: 'home', kcal: 180, items: [{ name: 'Besan chilla', kcal: 180 }] })[0]
    const j = remember(empty(), lessonOf(read, 'reader-v1')!)
    expect(j.foods!['besan chilla']).toMatchObject({ kcal: 180, from: 'reader', reader: 'reader-v1' })
    expect(lookup(j, '  besan   CHILLA ')).toMatchObject({ kcal: 180, own: false })
  })

  test('his own number wins, and the reader never replaces it', () => {
    let j = remember(empty(), { words: 'Poha', kcal: 250, from: 'reader', reader: 'r1' })
    j = remember(j, { words: 'poha', kcal: 300, from: 'him' })
    j = remember(j, { words: 'Poha', kcal: 260, from: 'reader', reader: 'r2' })
    expect(lookup(j, 'Poha')).toMatchObject({ kcal: 300, own: true })
    expect(j.foods!.poha.reader).toBeUndefined()
  })

  test('a counted food: "1 egg" and "3 eggs" are the same food, scaled', () => {
    expect(foodKey('3 eggs')).toBe(foodKey('1 egg'))
    const j = remember(empty(), { words: '3 eggs', kcal: 210, from: 'reader' })
    expect(lookup(j, '1 egg')).toMatchObject({ kcal: 70 })
    expect(lookup(j, '2 eggs')).toMatchObject({ kcal: 140 })
    // Weights and volumes are separate foods
    expect(foodKey('200 g paneer')).not.toBe(foodKey('100 g paneer'))
  })

  test('two devices: his own number beats the reader\'s, and counts of use take the higher', () => {
    const a = used(remember(empty(), { words: 'Poha', kcal: 300, from: 'him' }), 'Poha', 'm0')
    const b = used(used(remember(empty(), { words: 'Poha', kcal: 250, from: 'reader' }), 'Poha', 'm0'), 'Poha', 'm0')
    const out = mergeJournal({ ...a, foods: { poha: { ...a.foods!.poha, t: 1 } } }, { ...b, foods: { poha: { ...b.foods!.poha, t: 2 } } })
    expect(out.foods!.poha).toMatchObject({ kcal: 300, from: 'him', uses: { m0: 2 } })
  })
})

describe('amount, with no AI', () => {
  test('counts and portions are told apart', () => {
    expect(countOf('3 whole eggs')).toEqual({ n: 3, rest: 'whole eggs' })
    expect(countOf('1 scoop whey')).toEqual({ n: 1, rest: 'scoop whey' })
    expect(countOf('1 pack Marie biscuits')).toEqual({ n: 1, rest: 'pack Marie biscuits' })
    for (const t of ['250-300 ml milk', '200 g paneer', '1.5 roti', '1/2 katori dal', 'Milk (250-300 ml)', '2-3 dates']) expect(countOf(t)).toBeNull()
    expect(withCount('3 whole eggs', 4)).toBe('4 whole eggs')
  })

  test('count stepper on his own food: the words and number change, from the number for one', () => {
    const r = rowsFromRead({ id: 'a', text: '2 rotis', pending: { id: 'x', since: 0 } }, { cat: 'home', kcal: 240, items: [{ name: 'Roti', kcal: 240 }] })[0]
    expect(amountOf(r)).toEqual({ count: 2 })
    const three = setAmount([r], 'a', 3)[0]
    expect(three).toMatchObject({ text: '3 rotis', kcal: 360 })
    const one = setAmount([three], 'a', 1)[0]
    expect(one).toMatchObject({ text: '1 roti', kcal: 120 })
  })

  test('down to 1: "2 rotis" → "1 roti"', () => {
    expect(setAmount([{ id: 'a', text: '2 rotis', kcal: 240 }], 'a', 1)[0].text).toBe('1 roti')
  })

  test('down to 1: "2 glasses" → "1 glass" ("es" after s, sh, ch or x)', () => {
    expect(setAmount([{ id: 'a', text: '2 glasses of milk', kcal: 300 }], 'a', 1)[0].text).toBe('1 glass of milk')
    expect(setAmount([{ id: 'a', text: '3 peaches', kcal: 150 }], 'a', 1)[0].text).toBe('1 peach')
  })

  test('back up from 1: his exact words return, "2 rotis" stays "2 rotis"', () => {
    const one = setAmount([{ id: 'a', text: '2 rotis', kcal: 240 }], 'a', 1)
    const two = setAmount(one, 'a', 2)[0]
    expect(two.text).toBe('2 rotis')
    expect(two.said).toBeUndefined()
    expect(setAmount(setAmount(one, 'a', 3), 'a', 1)[0].text).toBe('1 roti')
  })

  test('he typed "1 roti": stepping up keeps "roti"', () => {
    expect(setAmount([{ id: 'a', text: '1 roti', kcal: 120 }], 'a', 2)[0].text).toBe('2 roti')
  })

  test('portion choices: the number scales from one portion, and the second line says so', () => {
    const r: MealItem = { id: 'a', text: 'Dal tadka', kcal: 181 }
    expect(amountOf(r)).toEqual({ portion: 1 })
    const half = setAmount([r], 'a', 0.5)[0]
    expect(half).toMatchObject({ kcal: 91, x: 0.5 })
    expect(rowAmount(half)).toBe('half portion')
    const more = setAmount([half], 'a', 1.5)[0]
    expect(more.kcal).toBe(272)   // 181 × 1.5, from the number for one portion, not from 91
    expect(portionNote(2)).toBe('2 portions')
    expect(portionNote(1.5)).toBe('1½ portions')
  })

  test('changed while it is still being read: the number follows the amount when it arrives', () => {
    const r: MealItem = { id: 'a', text: '2 parathas', pending: { id: 'x', since: 0 } }
    const four = setAmount([r], 'a', 4)[0]
    expect(four.kcal).toBeUndefined()
    const read = rowsFromRead(four, { cat: 'home', kcal: 500, items: [{ name: 'Paratha', kcal: 500 }] }, '2 parathas')[0]
    expect(read).toMatchObject({ text: '4 parathas', kcal: 1000 })
  })

  test('a plan line with a new count becomes his version in its place: the line\'s number times the amount', () => {
    let rows = setAmount(readMeal(breakfast).rows, 'p0', 4)
    const version = rows.find(r => r.for === 'p0')!
    expect(version).toMatchObject({ text: '4 whole eggs', ofLine: true })
    expect(rows.find(r => r.id === 'p0')?.struck).toBeDefined()
    expect(inPlace(rows, false).map(r => r.id)).toEqual([version.id, 'p1', 'p2'])
    // The line's number isn't known yet: the total stays as planned, no drop
    expect(total(view(rows))).toMatchObject({ kcal: 500, calculating: 2 })
    // It arrives: 500 − 210 + 210 × 4/3
    const j: Journal = { ...empty(), itemKcal: { '3 whole eggs': { kcal: 210 } } }
    expect(settle({ ...view(rows), rows: withKept(rows, j.itemKcal) }).find(r => r.id === version.id)?.kcal).toBe(280)
    expect(total(view(rows), j)).toMatchObject({ kcal: 500 - 210 + 280, approx: true, calculating: 0 })
    // Back to 3: the plan's line as it was
    rows = setAmount(rows, version.id, 3)
    expect(rows).toEqual(readMeal(breakfast).rows)
  })

  test('a plan line in portions: half of the milk', () => {
    const rows = setAmount(readMeal(breakfast).rows, 'p2', 0.5)
    const version = rows.find(r => r.for === 'p2')!
    expect(rowAmount(version)).toBe('250-300 ml · half portion')
    const j: Journal = { ...empty(), itemKcal: { 'milk (250-300 ml)': { kcal: 165 } } }
    expect(total(view(rows), j).kcal).toBe(500 - 165 + 83)
  })
})

describe('suggestions while adding', () => {
  let j = empty()
  j = remember(j, { words: 'Poha', kcal: 250, from: 'reader' })
  j = remember(j, { words: 'Masala chai', kcal: 90, from: 'reader' })
  j = remember(j, { words: 'Banana', kcal: 105, from: 'reader' })
  j = remember(j, { words: 'Paneer bhurji', kcal: 300, from: 'reader' })
  j = remember(j, { words: 'Pav bhaji', kcal: 400, from: 'reader' })
  for (const [w, n] of [['Poha', 5], ['Masala chai', 7], ['Banana', 2], ['Paneer bhurji', 1]] as const) for (let k = 0; k < n; k++) j = used(j, w, 'breakfast')
  j = used(j, 'Pav bhaji', 'dinner')

  test('before he types: up to 3 he has most often added to this meal', () => {
    expect(suggest(j, 'breakfast', '', []).map(f => f.words)).toEqual(['Masala chai', 'Poha', 'Banana'])
    expect(suggest(j, 'lunch', '', [])).toEqual([])   // no history: no line
  })

  test('while he types: matches from everything he has logged', () => {
    expect(suggest(j, 'breakfast', 'pa', []).map(f => f.words)).toEqual(['Paneer bhurji', 'Pav bhaji'])
    expect(suggest(j, 'breakfast', 'xyz', [])).toEqual([])
  })

  test('never a food already on this meal\'s list', () => {
    expect(suggest(j, 'breakfast', '', ['masala  CHAI']).map(f => f.words)).toEqual(['Poha', 'Banana', 'Paneer bhurji'])
  })
})

describe('the total stays steady', () => {
  test('while his version of a line is read, the line still counts; then it changes once', () => {
    const j: Journal = { ...empty(), itemKcal: { 'toast (2 slices)': { kcal: 150 } } }
    const { rows, version } = editLine(readMeal(breakfast).rows, 'p1', '1 aloo paratha')
    expect(total(view(rows), j)).toMatchObject({ kcal: 500, approx: false, calculating: 1 })
    const read = rows.map(r => (r.id === version!.id ? rowsFromRead(r, { cat: 'home', kcal: 290, items: [{ name: 'Aloo paratha', kcal: 290 }] })[0] : r))
    expect(total(view(read), j)).toMatchObject({ kcal: 500 - 150 + 290, approx: true, calculating: 0 })
  })

  test('his version known but the line not yet: still the plan, until both are in', () => {
    const { rows, version } = editLine(readMeal(breakfast).rows, 'p1', '1 aloo paratha')
    const read = rows.map(r => (r.id === version!.id ? { ...r, pending: undefined, kcal: 290 } : r))
    expect(total(view(read))).toMatchObject({ kcal: 500, calculating: 1 })
  })
})

describe('removed, with Undo', () => {
  test('undo after removing an added row puts it back where it was, as it was', () => {
    const rows: MealItem[] = [...readMeal(breakfast).rows, { id: 'a', text: 'Banana', kcal: 105 }, { id: 'b', text: 'Chai', kcal: 90 }]
    const out = removeRow(rows, 'a')
    expect(out.rows.map(r => r.id)).toEqual(['p0', 'p1', 'p2', 'b'])
    expect(total(view(out.rows)).kcal).toBe(500 + 90)
    expect(restoreRow(out.rows, out.gone!)).toEqual(rows)
    expect(total(view(restoreRow(out.rows, out.gone!))).kcal).toBe(500 + 105 + 90)
  })

  test('removing his version of a line shows the line again, struck; undo brings the version back', () => {
    const { rows, version } = editLine(readMeal(breakfast).rows, 'p1', '1 aloo paratha')
    const out = removeRow(rows, version!.id)
    expect(inPlace(out.rows, false).map(r => [r.id, !!r.struck])).toEqual([['p0', false], ['p1', true], ['p2', false]])
    expect(inPlace(restoreRow(out.rows, out.gone!), false).map(r => r.id)).toEqual(['p0', version!.id, 'p2'])
  })

  test('a plan line is never removed, only crossed out', () => {
    expect(removeRow(readMeal(breakfast).rows, 'p0').gone).toBeUndefined()
  })
})
