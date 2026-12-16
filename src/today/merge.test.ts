import { describe, expect, test } from 'vitest'
import { mergeJournal, stampJournal } from './merge'
import { emptyDay, type Journal, type MealItem, type MealLog } from './log'

const DAY = '2026-12-16'
const base = (): Journal => ({ start: '2026-12-01', joined: '2026-12-01', days: {} })
const rows: MealItem[] = [
  { id: 'p0', text: 'Fruit (1 katori)', plan: true },
  { id: 'p1', text: 'Curd (1 packet)', plan: true },
]
const withMeal = (j: Journal, meal: MealLog | null): Journal => {
  const d = j.days[DAY] ?? emptyDay()
  const meals = { ...d.meals }
  if (meal) meals.m0 = meal
  else delete meals.m0
  return { ...j, days: { ...j.days, [DAY]: { ...d, meals } } }
}
const meal = (r: MealItem[]): MealLog => ({ status: 'done', at: 800, planKcal: 300, rows: r })
const rowsOf = (j: Journal) => j.days[DAY].meals.m0?.rows ?? []

/** Both devices start from the same synced log, with the meal logged at t=1000. */
function shared() {
  const logged = stampJournal(base(), withMeal(base(), meal(rows)), 1000)
  return { a: logged, b: logged }
}

describe('a meal\'s rows on two devices', () => {
  test('one strikes a line, the other adds food: both are kept', () => {
    const { a, b } = shared()
    const a2 = stampJournal(a, withMeal(a, meal(rowsOf(a).map(r => (r.id === 'p1' ? { ...r, struck: 2000 } : r)))), 2000)
    const b2 = stampJournal(b, withMeal(b, meal([...rowsOf(b), { id: 'x1', text: 'besan laddoo', kcal: 180 }])), 2100)
    const merged = mergeJournal(a2, b2)
    expect(rowsOf(merged).find(r => r.id === 'p1')?.struck).toBe(2000)
    expect(rowsOf(merged).find(r => r.id === 'x1')?.kcal).toBe(180)
    // Either way round
    expect(rowsOf(mergeJournal(b2, a2)).map(r => r.id).sort()).toEqual(['p0', 'p1', 'x1'])
  })

  test('a removed row stays removed', () => {
    const { a } = shared()
    const added = stampJournal(a, withMeal(a, meal([...rowsOf(a), { id: 'x1', text: 'roti', kcal: 110 }])), 1500)
    const b = added
    const a2 = stampJournal(added, withMeal(added, meal(rowsOf(added).filter(r => r.id !== 'x1'))), 2000)
    expect(rowsOf(mergeJournal(b, a2)).some(r => r.id === 'x1')).toBe(false)
    expect(rowsOf(mergeJournal(a2, b)).some(r => r.id === 'x1')).toBe(false)
  })

  test('a row changed after it was removed elsewhere comes back', () => {
    const { a } = shared()
    const added = stampJournal(a, withMeal(a, meal([...rowsOf(a), { id: 'x1', text: 'roti', kcal: 110 }])), 1500)
    const removed = stampJournal(added, withMeal(added, meal(rowsOf(added).filter(r => r.id !== 'x1'))), 2000)
    const edited = stampJournal(added, withMeal(added, meal(rowsOf(added).map(r => (r.id === 'x1' ? { ...r, kcal: 120, own: true as const } : r)))), 2500)
    expect(rowsOf(mergeJournal(removed, edited)).find(r => r.id === 'x1')?.kcal).toBe(120)
  })

  test('one changes a plan line\'s words, the other strikes another line: both are kept', () => {
    const { a, b } = shared()
    const a2 = stampJournal(a, withMeal(a, meal([
      { ...rowsOf(a)[0], struck: 2000 }, { id: 'v1', text: 'apple', for: 'p0' }, rowsOf(a)[1],
    ])), 2000)
    const b2 = stampJournal(b, withMeal(b, meal(rowsOf(b).map(r => (r.id === 'p1' ? { ...r, struck: 2100 } : r)))), 2100)
    const merged = rowsOf(mergeJournal(a2, b2))
    expect(merged.find(r => r.id === 'p0')?.struck).toBe(2000)
    expect(merged.find(r => r.id === 'v1')?.for).toBe('p0')
    expect(merged.find(r => r.id === 'p1')?.struck).toBe(2100)
  })

  test('the newer change to the same row wins', () => {
    const { a, b } = shared()
    const a2 = stampJournal(a, withMeal(a, meal(rowsOf(a).map(r => (r.id === 'p1' ? { ...r, struck: 2000 } : r)))), 2000)
    const b2 = stampJournal(b, withMeal(b, meal(rowsOf(b))), 1000)   // unchanged
    expect(rowsOf(mergeJournal(b2, a2)).find(r => r.id === 'p1')?.struck).toBe(2000)
  })

  test('undoing the log on one device takes the meal away on both', () => {
    const { a, b } = shared()
    const undone = stampJournal(a, withMeal(a, null), 3000)
    expect(mergeJournal(b, undone).days[DAY].meals.m0).toBeUndefined()
    // Logged again later: only the new log's rows
    const again = stampJournal(undone, withMeal(undone, meal([{ id: 'x9', text: 'poha', kcal: 250 }])), 4000)
    expect(rowsOf(mergeJournal(b, again)).map(r => r.id)).toEqual(['x9'])
  })

  test('a log saved before rows existed still merges', () => {
    const old = stampJournal(base(), withMeal(base(), { status: 'done', at: 700 }), 500)
    const { a } = shared()
    expect(mergeJournal(old, a).days[DAY].meals.m0.rows).toHaveLength(2)
  })

  test('kept plan-line calories: the newest wins and nothing is lost', () => {
    const a = stampJournal(base(), { ...base(), itemKcal: { curd: { pending: { id: 'r', since: 0 } } } }, 1000)
    const b = stampJournal(base(), { ...base(), itemKcal: { curd: { kcal: 100 }, salad: { kcal: 40 } } }, 2000)
    const merged = mergeJournal(a, b)
    expect(merged.itemKcal?.curd.kcal).toBe(100)
    expect(merged.itemKcal?.salad.kcal).toBe(40)
  })
})
