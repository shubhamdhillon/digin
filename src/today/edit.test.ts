/* The meal sheet's one field: what his words do to the rows, and the main button's words. */
import { describe, expect, test } from 'vitest'
import { ownKcal } from './amount'
import { addFood, changeWords } from './edit'
import { remember } from './foods'
import {
  changed, inPlace, mainLabel, mealTotal, needsHint, nothingToLog, readMeal, restoreRow, rowNote, rowsFromRead, settle, struckAll, withKept,
  type MealView,
} from './meal'
import type { Journal, MealItem } from './log'

const empty = (): Journal => ({ start: '2026-12-01', joined: '2026-12-01', days: {} })
/* Test meal only */
const breakfast = { items: ['3 whole eggs', 'Toast (2 slices)', 'Milk (250-300 ml)'], kcal: 465 }
const view = (rows: MealItem[] = readMeal(breakfast).rows, planOff = false): MealView => ({ rows, planKcal: 465, planOff })
const total = (v: MealView, j: Journal = empty()) => mealTotal({ ...v, rows: settle({ ...v, rows: withKept(v.rows, j.itemKcal) }) })
const label = (v: MealView, j: Journal = empty()) => mainLabel(v, total(v, j))

describe('his own number, typed with the words', () => {
  test('"210 cal", "210 kcal", "210 calories" and "1 bar 210cal" are his number', () => {
    expect(ownKcal('protein bar 210 cal')).toEqual({ words: 'protein bar', kcal: 210 })
    expect(ownKcal('chai 90 kcal')).toEqual({ words: 'chai', kcal: 90 })
    expect(ownKcal('dal 150 calories')).toEqual({ words: 'dal', kcal: 150 })
    expect(ownKcal('1 bar 210cal')).toEqual({ words: '1 bar', kcal: 210 })
    expect(ownKcal('210 cal')).toEqual({ words: '', kcal: 210 })
  })

  test('"100 g paneer" is not calories', () => {
    expect(ownKcal('100 g paneer')).toBeNull()
    expect(ownKcal('2 calorie-free drinks')).toBeNull()
  })

  test('added with his number: no read, no "~", the words without the calories part', () => {
    const c = addFood(empty(), [], 'protein bar 210 cal')
    expect(c.read).toBeUndefined()
    expect(c.rows[0]).toMatchObject({ text: 'protein bar', kcal: 210, own: true })
    expect(c.learn).toBe(c.rows[0])
    expect(total(view([...readMeal(breakfast).rows, c.rows[0]]))).toMatchObject({ kcal: 465 + 210, approx: false })
  })

  test('on a row that needs calories: his number, no more read', () => {
    const r: MealItem = { id: 'a', text: 'Mom\'s chilla', pending: { id: 'x', since: 0, stuck: true, failed: true } }
    const c = changeWords(empty(), [r], 'a', 'Mom\'s chilla 240 cal')
    expect(c.rows[0]).toMatchObject({ text: 'Mom\'s chilla', kcal: 240, own: true })
    expect(c.rows[0].pending).toBeUndefined()
    expect(c.cancel).toEqual(['x'])
  })

  test('on a plan line: his version with his number takes the line\'s place', () => {
    const j: Journal = { ...empty(), itemKcal: { 'toast (2 slices)': { kcal: 150 } } }
    const c = changeWords(j, readMeal(breakfast).rows, 'p1', 'Toast (2 slices) 180 cal')
    const mine = c.rows.find(r => r.for === 'p1')!
    expect(mine).toMatchObject({ text: 'Toast (2 slices)', kcal: 180, own: true })
    expect(inPlace(c.rows, false).map(r => r.id)).toEqual(['p0', mine.id, 'p2'])
    expect(total(view(c.rows), j).kcal).toBe(465 - 150 + 180)
  })
})

describe('changing a row\'s words', () => {
  test('a typed count change on a plan line: the line\'s number, scaled, no read', () => {
    const j: Journal = { ...empty(), itemKcal: { '3 whole eggs': { kcal: 210 } } }
    const c = changeWords(j, readMeal(breakfast).rows, 'p0', '2 whole eggs')
    expect(c.read).toBeUndefined()
    const mine = c.rows.find(r => r.for === 'p0')!
    expect(mine).toMatchObject({ text: '2 whole eggs', ofLine: true })
    expect(total(view(c.rows), j)).toMatchObject({ kcal: 465 - 210 + 140, calculating: 0 })
    // And back: the plan's line as it was
    expect(changeWords(j, c.rows, mine.id, '3 whole eggs').rows).toEqual(readMeal(breakfast).rows)
  })

  test('a typed count change on his own row: scaled from the remembered number, no read', () => {
    const j = remember(empty(), { words: '2 rotis', kcal: 240, from: 'reader' })
    const first = addFood(j, [], '2 rotis')
    expect(first.read).toBeUndefined()
    const c = changeWords(j, first.rows, first.rows[0].id, '3 rotis')
    expect(c.read).toBeUndefined()
    expect(c.rows[0]).toMatchObject({ text: '3 rotis', kcal: 360 })
  })

  test('new words are read; words he has had before are not', () => {
    const j = remember(empty(), { words: 'Poha', kcal: 250, from: 'reader' })
    const rows: MealItem[] = [{ id: 'a', text: 'Upma', kcal: 200 }]
    expect(changeWords(j, rows, 'a', 'Poha')).toMatchObject({ rows: [{ id: 'a', text: 'Poha', kcal: 250 }] })
    const c = changeWords(j, rows, 'a', 'Sabudana khichdi')
    expect(c.read).toMatchObject({ id: 'a', text: 'Sabudana khichdi' })
  })

  test('unchanged words change nothing', () => {
    const rows = readMeal(breakfast).rows
    expect(changeWords(empty(), rows, 'p1', ' Toast (2 slices) ').rows).toBe(rows)
  })

  test('cleared words on a plan line: crossed out', () => {
    const c = changeWords(empty(), readMeal(breakfast).rows, 'p1', '  ')
    expect(c.rows.find(r => r.id === 'p1')?.struck).toBeDefined()
    expect(c.line).toEqual({ text: 'Toast (2 slices)', later: false })
    expect(c.gone).toBeUndefined()
  })

  test('cleared words on his row: removed, with Undo', () => {
    const rows: MealItem[] = [...readMeal(breakfast).rows, { id: 'a', text: 'Banana', kcal: 105 }]
    const c = changeWords(empty(), rows, 'a', '')
    expect(c.rows.map(r => r.id)).toEqual(['p0', 'p1', 'p2'])
    expect(restoreRow(c.rows, c.gone!)).toEqual(rows)
  })
})

describe('the main button', () => {
  test('nothing changed: "Ate this · 465 cal"', () => {
    expect(label(view())).toBe('Ate this · 465 cal')
  })

  test('after changes, with "~" when an estimate is in it', () => {
    const v = view([...readMeal(breakfast).rows, { id: 'a', text: 'Chai', kcal: 95 }])
    expect(label(v)).toBe('Log with changes · ~560 cal')
    expect(label(view([...readMeal(breakfast).rows, { id: 'a', text: 'Chai', kcal: 95, own: true }]))).toBe('Log with changes · 560 cal')
  })

  test('while a row is still being read: "so far"', () => {
    const v = view([...readMeal(breakfast).rows, { id: 'a', text: 'Kheer', pending: { id: 'x', since: 0 } }])
    expect(label(v)).toBe('Log with changes · 465 cal so far')
  })

  test('every line crossed out and nothing added: "Nothing to log"', () => {
    const v = view(readMeal(breakfast).rows.map(r => ({ ...r, struck: 1 })))
    expect(nothingToLog(v)).toBe(true)
    expect(label(v)).toBe('Nothing to log')
    expect(nothingToLog(view([...v.rows, { id: 'a', text: 'Pizza', kcal: 700 }]))).toBe(false)
  })

  test('the line about food that needs calories', () => {
    expect(needsHint(1)).toBe('1 item needs calories. Tap it to add them.')
    expect(needsHint(2)).toBe('2 items need calories. Tap them to add them.')
  })
})

describe('rows', () => {
  test('one send with several foods: their names as the second line, quietly', () => {
    const r = rowsFromRead({ id: 'a', text: 'dal chawal and salad', pending: { id: 'x', since: 0 } },
      { cat: 'home', kcal: 420, items: [{ name: 'Dal', kcal: 150 }, { name: 'Rice', kcal: 230 }, { name: 'Salad', kcal: 40 }] })[0]
    expect(rowNote(r, true)).toEqual({ text: 'Dal, Rice, Salad', tone: 'quiet' })
    expect(rowNote({ id: 'b', text: 'Banana', kcal: 105 }, true)).toBeNull()
  })

  test('"Something else" (old drafts and logs, the night question) shows as every line crossed out', () => {
    const v = struckAll({ rows: [...readMeal(breakfast).rows, { id: 'a', text: 'Pizza', kcal: 700 }], planOff: true }, 9)
    expect(v.planOff).toBe(false)
    expect(v.rows.filter(r => r.plan).every(r => r.struck === 9)).toBe(true)
    expect(total(view(v.rows)).kcal).toBe(700)
    expect(changed(v)).toBe(true)
    // An old "had something else" log reads the same way
    const old = readMeal(breakfast, { status: 'swap', at: 800, cat: 'pizza', kcal: 700, name: 'Pizza', text: '2 slices of pizza' })
    expect(total(view(struckAll(old).rows)).kcal).toBe(700)
  })
})
