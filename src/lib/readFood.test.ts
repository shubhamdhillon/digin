import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { READ_WAIT_MS, usableRead, type FoodRead } from './readFood'
import { editLine, inPlace, itemKey, linkStruck, mealTotal, readMeal, rowNote, rowsFromRead, withKept } from '../today/meal'
import { patchPending } from '../today/useFoodQueue'
import type { Journal, MealLog } from '../today/log'

/* What the server sends when the AI lists the food but leaves out its short name:
   logged as "ok", but marked "not food" by clean() in api/read-food.ts. The cause of the bare warning mark. */
const noName: FoodRead = {
  notFood: true, heard: '3 egg whites bhurji', cat: 'home',
  items: [{ name: 'Egg white bhurji', kcal: 154.6, protein: 11 }], kcal: 155, protein: 11,
}

describe('an "ok" answer always counts', () => {
  test('foods listed without a short name are used, not turned into "needs calories"', () => {
    const r = usableRead(noName)!
    expect(r).toMatchObject({ notFood: false, name: 'Egg white bhurji', kcal: 155 })
  })

  test('zero calories is an answer (water, black tea)', () => {
    expect(usableRead({ ...noName, notFood: false, items: [{ name: 'Water', kcal: 0, protein: 0 }], kcal: 0 })?.kcal).toBe(0)
  })

  test('only an answer with nothing in it is "couldn\'t read"', () => {
    expect(usableRead({ ...noName, items: [] })).toBeNull()
  })

  test('the edited row from the live failure gets its number, in the line\'s place', () => {
    const egg = '4 egg whites bhurji (1 tsp oil + onion, tomato, spinach)'
    const meal = { items: ['Toast (2 slices)', egg], kcal: 400 }
    const { rows, version } = editLine(readMeal(meal).rows, 'p1', '3 egg whites bhurji')
    const read = rowsFromRead(version!, usableRead(noName)!)
    expect(read).toHaveLength(1)
    expect(read[0]).toMatchObject({ id: version!.id, kcal: 155, for: 'p1' })
    expect(read[0].pending).toBeUndefined()
    expect(rowNote(read[0], true)).toBeNull()   // no "Needs calories", no mark
    const after = rows.map(r => (r.id === version!.id ? read[0] : r))
    expect(inPlace(after, false).map(r => r.id)).toEqual(['p0', version!.id])
  })

  test('the struck line\'s answer lands on its kept number and on the logged row, whatever the case of its words', () => {
    const egg = '4 Egg whites  bhurji (1 tsp oil + onion, tomato, spinach)'
    const meal = { items: ['Toast (2 slices)', egg], kcal: 400 }
    const { rows } = editLine(readMeal(meal).rows, 'p1', '3 egg whites bhurji')
    const j0: Journal = { start: '2026-12-01', joined: '2026-12-01', days: {} }
    const linked = linkStruck(j0, { rows, planOff: false })
    const logged: MealLog = { status: 'done', at: 500, planKcal: 400, rows: linked.rows }
    const j: Journal = { ...linked.j, days: { '2026-12-16': { meals: { m0: logged }, water: 0, extras: [], walks: [] } } }
    const key = itemKey(egg)
    const id = j.itemKcal![key].pending!.id
    const line = usableRead({ ...noName, items: [{ name: 'Egg bhurji', kcal: 230, protein: 20 }], kcal: 230 })!
    const done = patchPending(j, id, n => { const k = { ...n, kcal: line.kcal }; delete k.pending; return k }, r => rowsFromRead(r, line))!
    expect(done.itemKcal![key].kcal).toBe(230)
    expect(done.days['2026-12-16'].meals.m0.rows!.find(r => r.id === 'p1')?.kcal).toBe(230)
    // A draft finds it by the same words, however they're cased or spaced
    expect(withKept(rows, done.itemKcal).find(r => r.id === 'p1')?.kcal).toBe(230)
    expect(mealTotal(readMeal(meal, done.days['2026-12-16'].meals.m0)).calculating).toBe(1)   // only his version still reading
  })
})

describe('the phone waits for the server', () => {
  test('longer than the server can take, plus a margin', () => {
    const vercel = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')) as { functions: Record<string, { maxDuration: number }> }
    const server = vercel.functions['api/read-food.ts'].maxDuration * 1000
    expect(READ_WAIT_MS).toBeGreaterThanOrEqual(server + 3000)
  })
})
