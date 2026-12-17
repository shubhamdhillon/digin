import { describe, expect, test } from 'vitest'
import { patchPending } from './useFoodQueue'
import {
  lineShare, rowName, rowNote, changed, editLine, eatenDish, eatenLine, inPlace, linkStruck, mealTotal, needsLine, plannedRows, putBack, readMeal, rowsFromRead, splitItem,
  withKept, type MealView,
} from './meal'
import type { Journal, MealItem, MealLog } from './log'

/* Test meal only: the Office Lunch from the meal sheet design */
const lunch = { items: ['Canteen rice (250–300 ml)', 'Dal or sabzi (1 katori)', 'Curd (1 packet)', 'Salad (1 plate)'], kcal: 550 }
const fresh = (): MealView => readMeal(lunch)
/** Struck just now: inside the 8 seconds a crossed-out line has to get its number */
const NOW = Date.now()
const strike = (v: MealView, id: string, row: Partial<MealItem> = {}): MealView =>
  ({ ...v, rows: v.rows.map(r => (r.id === id ? { ...r, struck: NOW, ...row } : r)) })
const add = (v: MealView, row: Partial<MealItem>): MealView =>
  ({ ...v, rows: [...v.rows, { id: `a${v.rows.length}`, text: row.name ?? 'food', ...row }] })

describe('the total', () => {
  test('nothing changed: the plan\'s calories, no "~"', () => {
    const t = mealTotal(fresh())
    expect(t).toMatchObject({ kcal: 550, approx: false, calculating: 0, needs: 0, empty: false })
    expect(eatenLine(t).text).toBe('550 cal')
    expect(changed(fresh())).toBe(false)
  })

  test('one item struck: the plan minus its number, with "~"', () => {
    const v = strike(fresh(), 'p2', { kcal: 100 })
    expect(mealTotal(v)).toMatchObject({ kcal: 450, approx: true })
    expect(changed(v)).toBe(true)
  })

  test('one item added: the plan plus its number, with "~"', () => {
    const v = add(fresh(), { name: 'Roti', kcal: 110 })
    expect(mealTotal(v)).toMatchObject({ kcal: 660, approx: true })
    expect(eatenLine(mealTotal(v)).text).toBe('~660 cal')
  })

  test('struck and added together add up (no curd, one roti extra)', () => {
    const v = add(strike(fresh(), 'p2', { kcal: 100 }), { name: 'Roti', kcal: 110 })
    expect(mealTotal(v).kcal).toBe(550 - 100 + 110)
  })

  test('Something else: none of the plan, only what was added', () => {
    const empty = { ...fresh(), planOff: true }
    expect(mealTotal(empty)).toMatchObject({ kcal: 0, empty: true })
    const v = add(empty, { name: 'Besan laddoo', kcal: 180 })
    expect(mealTotal(v)).toMatchObject({ kcal: 180, approx: true, empty: false })
    expect(eatenDish(v)).toBe('Besan laddoo')
  })

  test('an item with no calories counts as nothing, and says so', () => {
    const v = add(fresh(), { name: 'Besan laddoo', pending: { id: 'x', since: 0, stuck: true } })
    const t = mealTotal(v)
    expect(t).toMatchObject({ kcal: 550, approx: false, needs: 1, calculating: 0 })
    expect(eatenLine(t)).toEqual({ text: 'Needs calories', tone: 'needs' })
    expect(needsLine(1)).toBe('1 item needs calories')
    expect(needsLine(2)).toBe('2 items need calories')
  })

  test('an item still being read counts as nothing until it arrives', () => {
    const v = add(fresh(), { name: 'Besan laddoo', pending: { id: 'x', since: 0 } })
    expect(mealTotal(v)).toMatchObject({ kcal: 550, calculating: 1, needs: 0 })
    expect(eatenLine(mealTotal(v)).text).toBe('Calculating calories')
    const struck = strike(fresh(), 'p2', { pending: { id: 'y', since: 0 } })
    expect(mealTotal(struck)).toMatchObject({ kcal: 550, calculating: 1 })
  })

  test('the plan part never goes below 0', () => {
    const v = strike(strike(fresh(), 'p0', { kcal: 400 }), 'p1', { kcal: 300 })
    expect(mealTotal(v).kcal).toBe(0)
  })

  test('every line struck: none of the plan, and the struck lines need no numbers', () => {
    let v = fresh()
    for (const r of v.rows) v = strike(v, r.id)
    expect(mealTotal(v)).toMatchObject({ kcal: 0, calculating: 0, needs: 0 })
  })

  test('a number he gave himself has no "~"', () => {
    const v = add(fresh(), { name: 'Roti', kcal: 120, own: true })
    expect(mealTotal(v)).toMatchObject({ kcal: 670, approx: false })
  })

  test('a plan with no lines: its calories, and added food on top', () => {
    const plain = readMeal({ items: [], kcal: 500 })
    expect(mealTotal(plain).kcal).toBe(500)
    expect(mealTotal(add(plain, { kcal: 90 })).kcal).toBe(590)
  })
})

describe('rows', () => {
  test('an amount in brackets goes under the name; anything else is all name', () => {
    expect(splitItem('Canteen rice (250–300 ml)')).toEqual({ name: 'Canteen rice', amount: '250–300 ml' })
    expect(splitItem('2 rotis with ghee')).toEqual({ name: '2 rotis with ghee' })
    expect(splitItem('(1 katori)')).toEqual({ name: '(1 katori)' })
  })

  test('one row with a three-food breakdown: his words, one number, whole calories that add up', () => {
    const row: MealItem = { id: 'a1', text: 'dal, 2 roti and salad', pending: { id: 'x', since: 0 } }
    const out = rowsFromRead(row, { cat: 'home', name: 'Dal, roti, salad', kcal: 330, items: [{ name: 'Dal', kcal: 110.4 }, { name: 'Roti', kcal: 179.6 }, { name: 'Salad', kcal: 40.5 }] })
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ id: 'a1', text: 'dal, 2 roti and salad', kcal: 110 + 180 + 41 })
    expect(out[0].parts).toEqual([{ name: 'Dal', kcal: 110 }, { name: 'Roti', kcal: 180 }, { name: 'Salad', kcal: 41 }])
    expect(out[0].pending).toBeUndefined()
    expect(rowName(out[0])).toBe('Dal, 2 roti and salad')
    // One food: no breakdown
    expect(rowsFromRead(row, { cat: 'home', kcal: 110, items: [{ name: 'Dal', kcal: 110 }] })[0].parts).toBeUndefined()
  })

  test('a plan line read takes the whole number and stays one row', () => {
    const row: MealItem = { id: 'p2', text: 'Curd (1 packet)', plan: true, struck: Date.now(), pending: { id: 'x', since: 0 } }
    const out = rowsFromRead(row, { cat: 'home', kcal: 100, items: [{ name: 'Curd', kcal: 60.4 }, { name: 'Sugar', kcal: 40.4 }] })
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ id: 'p2', plan: true, kcal: 100 })
  })

  test('a struck plan line is read once and kept', () => {
    const j: Journal = { start: '2026-12-01', joined: '2026-12-01', days: {} }
    const v = strike(fresh(), 'p2')
    const first = linkStruck(j, v)
    const kept = Object.values(first.j.itemKcal ?? {})
    expect(kept).toHaveLength(1)
    expect(first.rows[2].pending?.id).toBe(kept[0].pending?.id)
    // Known: the number comes straight from the kept list, nothing is read again
    const known: Journal = { ...j, itemKcal: { 'curd (1 packet)': { kcal: 100 } } }
    const again = linkStruck(known, v)
    expect(again.j).toBe(known)
    expect(again.rows[2].kcal).toBe(100)
    expect(withKept(v.rows, known.itemKcal)[2].kcal).toBe(100)
  })
})

describe('a plan line he changed', () => {
  const edited = () => {
    const { rows, version } = editLine(fresh().rows, 'p2', '1 besan laddoo', NOW)
    return { view: { ...fresh(), rows }, version: version! }
  }

  test('the line is struck and his version takes its place, read for calories', () => {
    const { view, version } = edited()
    expect(view.rows.find(r => r.id === 'p2')?.struck).toBe(NOW)
    expect(version).toMatchObject({ text: '1 besan laddoo', for: 'p2' })
    expect(version.pending).toBeDefined()
    expect(inPlace(view.rows, false).map(r => r.id)).toEqual(['p0', 'p1', version.id, 'p3'])
    expect(changed(view)).toBe(true)
  })

  test('its total: the plan minus the line, plus his version', () => {
    const { view, version } = edited()
    const waiting = withKept(view.rows, { 'curd (1 packet)': { kcal: 100 } })
    // While his version is read, the line still counts: the total doesn't move
    expect(mealTotal({ ...view, rows: waiting })).toMatchObject({ kcal: 550, calculating: 1 })
    const read = waiting.map(r => (r.id === version.id ? rowsFromRead(r, { cat: 'sweets', kcal: 180, items: [{ name: 'Besan laddoo', kcal: 180 }] })[0] : r))
    expect(mealTotal({ ...view, rows: read })).toMatchObject({ kcal: 550 - 100 + 180, approx: true, calculating: 0 })
    expect(eatenDish({ ...view, rows: read })).toBe('Canteen rice, Dal or sabzi')
  })

  test('putting it back: the plan as it was, nothing changed', () => {
    const { view } = edited()
    const back = putBack(view.rows, 'p2')
    expect(back).toEqual(plannedRows(lunch))
    expect(mealTotal({ ...view, rows: back })).toMatchObject({ kcal: 550, approx: false })
    expect(changed({ ...view, rows: back })).toBe(false)
  })

  test('one change with several foods: one row in the line\'s place, and put back removes it', () => {
    const { view, version } = edited()
    const read = view.rows.flatMap(r => (r.id === version.id
      ? rowsFromRead(r, { cat: 'home', kcal: 290, items: [{ name: 'Dal', kcal: 110 }, { name: 'Roti', kcal: 180 }] }) : [r]))
    expect(read.filter(r => r.for === 'p2')).toHaveLength(1)
    expect(inPlace(read, false).map(r => r.id)).toEqual(['p0', 'p1', version.id, 'p3'])
    expect(putBack(read, 'p2')).toEqual(plannedRows(lunch))
  })

  test('removing his version leaves the line struck', () => {
    const { view, version } = edited()
    const left = view.rows.filter(r => r.id !== version.id)
    expect(left.find(r => r.id === 'p2')?.struck).toBe(NOW)
    expect(inPlace(left, false).map(r => r.id)).toEqual(['p0', 'p1', 'p2', 'p3'])
  })

  test('done without changing the words changes nothing', () => {
    const rows = fresh().rows
    expect(editLine(rows, 'p2', ' Curd (1 packet) ').rows).toBe(rows)
  })

  test('under Something else his version stays on the list', () => {
    const { view, version } = edited()
    expect(inPlace(view.rows, true).map(r => r.id)).toEqual([version.id])
  })
})

describe('logged before the numbers arrive', () => {
  const DAY = '2026-12-16'
  const egg = '4 egg whites bhurji (1 tsp oil + onion, tomato, spinach)'
  const breakfast = { items: ['Toast (2 slices)', egg], kcal: 400 }
  const read = (kcal: number) => ({ notFood: false, cat: 'home' as const, items: [{ name: 'Egg bhurji', kcal, protein: 0 }], kcal, protein: 0 })

  /** He changes the egg line's words and logs straight away, before anything is read */
  function loggedEarly() {
    const { rows, version } = editLine(readMeal(breakfast).rows, 'p1', '3 egg whites bhurji', Date.now())
    const j0: Journal = { start: '2026-12-01', joined: '2026-12-01', days: {} }
    const linked = linkStruck(j0, { rows, planOff: false })
    const meal: MealLog = { status: 'done', at: 500, planKcal: 400, rows: linked.rows }
    const j: Journal = { ...linked.j, days: { [DAY]: { meals: { m0: meal }, water: 0, extras: [], walks: [] } } }
    const view = () => readMeal(breakfast, j.days[DAY].meals.m0)
    return { j, version: version!, view }
  }

  test('an edited plan line logged before its number arrives: logged as shown, still calculating', () => {
    const { j, version } = loggedEarly()
    const v = readMeal(breakfast, j.days[DAY].meals.m0)
    expect(inPlace(v.rows, false).map(r => r.id)).toEqual(['p0', version.id])   // the old line stays hidden
    const t = mealTotal(v)
    expect(t).toMatchObject({ kcal: 400, calculating: 2, needs: 0 })
    expect(eatenLine(t).text).toBe('Calculating calories')
    // The plan line's read starts at once: no hidden wait
    const line = Object.values(j.itemKcal!)[0]
    expect(line.pending!.after).toBeUndefined()
  })

  test('the numbers arrive and the total and tile update by themselves', () => {
    const { j, version } = loggedEarly()
    const lineId = Object.values(j.itemKcal!)[0].pending!.id
    const j1 = patchPending(j, version.pending!.id, n => n, r => rowsFromRead(r, read(150)))!
    const j2 = patchPending(j1, lineId, n => { const k = { ...n, kcal: 230 }; delete k.pending; return k })!
    const t = mealTotal(readMeal(breakfast, j2.days[DAY].meals.m0))
    expect(t).toMatchObject({ kcal: 400 - 230 + 150, approx: true, calculating: 0, needs: 0 })
    expect(eatenLine(t).text).toBe('~320 cal')
    expect(Object.values(j2.itemKcal!)[0].kcal).toBe(230)   // kept, never asked again
  })

  test('his version\'s read gives up: the tile says "Needs calories"', () => {
    const { j, version } = loggedEarly()
    const j1 = patchPending(j, version.pending!.id, n => ({ ...n, pending: { ...n.pending!, stuck: true, failed: true } }))!
    const t = mealTotal(readMeal(breakfast, j1.days[DAY].meals.m0))
    expect(eatenLine(t)).toEqual({ text: 'Needs calories', tone: 'needs' })
    const row = j1.days[DAY].meals.m0.rows!.find(r => r.id === version.id)!
    expect(rowNote(row, true)).toEqual({ text: 'Needs calories', tone: 'needs' })
  })

  test('the plan line\'s own read gives up: it counts as its share, never asks him', () => {
    const { j, version } = loggedEarly()
    const lineId = Object.values(j.itemKcal!)[0].pending!.id
    const j1 = patchPending(j, version.pending!.id, n => n, r => rowsFromRead(r, read(150)))!
    const j2 = patchPending(j1, lineId, n => ({ ...n, pending: { ...n.pending!, stuck: true, failed: true } }))!
    const v = readMeal(breakfast, j2.days[DAY].meals.m0)
    expect(lineShare(v)).toBe(200)
    expect(mealTotal(v)).toMatchObject({ kcal: 400 - 200 + 150, approx: true, needs: 0, calculating: 0 })
    expect(inPlace(v.rows, false).map(r => r.id)).toEqual(['p0', version.id])   // still hidden
    // The real number replaces the share when it arrives
    const j3 = patchPending(j2, lineId, n => { const k = { ...n, kcal: 230 }; delete k.pending; return k })!
    expect(mealTotal(readMeal(breakfast, j3.days[DAY].meals.m0)).kcal).toBe(400 - 230 + 150)
  })

  test('offline: the row waits for the internet, with no mark', () => {
    const { version } = loggedEarly()
    expect(rowNote(version, false)).toEqual({ text: 'Waiting for internet', tone: 'wait' })
    expect(rowNote(version, true, 1000)).toBeNull()
    expect(rowNote(plannedRows(lunch)[0], true)).toEqual({ text: '250–300 ml' })
  })
})

describe('logs saved before the meal sheet', () => {
  test('"done" with no rows: the plan as it is', () => {
    const v = readMeal(lunch, { status: 'done', at: 800 })
    expect(v.rows).toEqual(plannedRows(lunch))
    expect(mealTotal(v).kcal).toBe(550)
  })

  test('"had something else": none of the plan, and what he had', () => {
    const l: MealLog = { status: 'swap', at: 800, cat: 'pizza', kcal: 700, name: 'Pizza', text: '2 slices of pizza' }
    const v = readMeal(lunch, l)
    expect(v.planOff).toBe(true)
    expect(mealTotal(v)).toMatchObject({ kcal: 700, approx: true })
    expect(eatenDish(v)).toBe('2 slices of pizza')   // his words
  })

  test('"had something else" with a breakdown: one row each', () => {
    const l: MealLog = { status: 'swap', at: 800, cat: 'home', kcal: 300, name: 'Dal and roti', items: [{ name: 'Dal', kcal: 150 }, { name: 'Roti', kcal: 150 }] }
    expect(mealTotal(readMeal(lunch, l)).kcal).toBe(300)
    expect(counted(readMeal(lunch, l))).toHaveLength(2)
  })

  test('the assumed 400 on food that couldn\'t be read is dropped', () => {
    const l: MealLog = { status: 'swap', at: 800, cat: 'other', kcal: 400, text: 'something', pending: { id: 'x', since: 0, stuck: true, failed: true } }
    expect(mealTotal(readMeal(lunch, l))).toMatchObject({ kcal: 0, needs: 1 })
  })

  test('a skipped meal reads as the plan', () => {
    expect(readMeal(lunch, { status: 'skip', at: 800 }).planOff).toBe(false)
  })
})

/** Added rows of a view */
function counted(v: MealView) { return v.rows.filter(r => !r.plan) }
