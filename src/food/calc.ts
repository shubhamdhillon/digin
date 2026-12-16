/*
  Works out what a meal holds from the food list. No network, no AI: the same
  file runs on the phone and in the server functions.

  How it rounds, so what the screen shows always adds up:
  - A named portion: one portion is rounded, then multiplied by the count (310 × 3 = 930).
  - Grams or ml: the item is rounded once.
  - A total is the sum of the rounded items.
  kcal, sodium and caffeine round to whole numbers, grams to one decimal, half up.

  Unknown stays unknown: a blank number on the list comes back as null for that
  item, and the total lists which items it couldn't count.
*/
import { GRADES, NUTRIENTS, type Food, type FoodPortion, type Grade, type Nutrient } from './types.ts'

export type Amount =
  | { g: number }
  | { ml: number }
  | { portion?: string; count?: number }   // no portion: the food's default one; no count: 1

export interface CalcInput { food: Food; portions: FoodPortion[]; amount: Amount }

export type Numbers = Record<Nutrient, number | null>

export interface ItemResult {
  ok: true
  food_id: string
  name: string
  source: string
  grade: Grade
  /** How much was counted, in the food's own unit (g or ml) */
  qty: number
  unit: 'g' | 'ml'
  /** The portion it used, when the amount was a portion */
  portion?: { unit: string; label: string; amount: number; count: number; assumed: boolean }
  numbers: Numbers
}
export interface ItemRefused { ok: false; food_id: string; name: string; reason: string }

export interface CalcResult {
  items: (ItemResult | ItemRefused)[]
  /** Sum of the counted items' rounded numbers; null when no counted item knows it */
  total: Numbers
  /** For each number, the items (by index) whose value was unknown, so the total is short of them */
  unknown: Record<Nutrient, number[]>
  /** The weakest grade among the counted items */
  grade: Grade | null
}

const DECIMALS: Record<Nutrient, number> = {
  kcal: 0, protein_g: 1, carbs_g: 1, fat_g: 1, fibre_g: 1, added_sugar_g: 1, sat_fat_g: 1, sodium_mg: 0, alcohol_g: 1, caffeine_mg: 0,
}

/** Half up, after clearing floating-point noise, so 202.5 is 203 and 309.825 is 309.8 (not 309.82499…). */
export function roundHalfUp(x: number, decimals = 0): number {
  const f = 10 ** decimals
  const scaled = Number((x * f).toPrecision(12))
  return Math.floor(scaled + 0.5) / f
}

const tidy = (x: number) => Number(x.toPrecision(12))

/** The amount in the food's own unit, or why it can't be worked out without assuming. */
function quantity(food: Food, portions: FoodPortion[], amount: Amount):
  { qty: number; portion?: ItemResult['portion'] } | { reason: string } {
  if ('g' in amount || 'ml' in amount) {
    const given = 'g' in amount ? amount.g : amount.ml
    const unit = 'g' in amount ? 'g' : 'ml'
    if (!(given >= 0) || !Number.isFinite(given)) return { reason: 'The amount is not a number' }
    if (unit === food.per) return { qty: given }
    if (!food.g_per_ml) return { reason: `${food.name} is listed per ${food.per}, and the list has no weight per ml to convert ${unit}` }
    return { qty: tidy(unit === 'g' ? given / food.g_per_ml : given * food.g_per_ml) }
  }
  const count = amount.count ?? 1
  if (!(count >= 0) || !Number.isFinite(count)) return { reason: 'The count is not a number' }
  const own = portions.filter(p => p.food_id === food.id)
  const want = amount.portion?.trim().toLowerCase()
  const p = want
    ? own.find(x => x.label.trim().toLowerCase() === want) ?? own.find(x => x.unit.trim().toLowerCase() === want)
    : own.find(x => x.is_default)
  if (!p) return { reason: want ? `${food.name} has no portion called “${amount.portion}”` : `${food.name} has no default portion` }
  return { qty: tidy(p.amount * count), portion: { unit: p.unit, label: p.label, amount: p.amount, count, assumed: !want } }
}

export function calcItem({ food, portions, amount }: CalcInput): ItemResult | ItemRefused {
  const q = quantity(food, portions, amount)
  if ('reason' in q) return { ok: false, food_id: food.id, name: food.name, reason: q.reason }
  const numbers = {} as Numbers
  for (const n of NUTRIENTS) {
    const per100 = food[n]
    if (per100 === null || per100 === undefined) { numbers[n] = null; continue }
    numbers[n] = q.portion
      // One portion rounded, then times the count (rounded again only to clear noise, or for half portions)
      ? roundHalfUp(roundHalfUp((per100 * q.portion.amount) / 100, DECIMALS[n]) * q.portion.count, DECIMALS[n])
      : roundHalfUp((per100 * q.qty) / 100, DECIMALS[n])
  }
  return { ok: true, food_id: food.id, name: food.name, source: food.source, grade: food.grade, qty: q.qty, unit: food.per, ...(q.portion ? { portion: q.portion } : {}), numbers }
}

export function calc(inputs: CalcInput[]): CalcResult {
  const items = inputs.map(calcItem)
  const total = {} as Numbers
  const unknown = {} as Record<Nutrient, number[]>
  for (const n of NUTRIENTS) {
    let sum: number | null = null
    unknown[n] = []
    items.forEach((it, i) => {
      if (!it.ok) return
      const v = it.numbers[n]
      if (v === null) unknown[n].push(i)
      else sum = (sum ?? 0) + v
    })
    total[n] = sum === null ? null : roundHalfUp(sum, DECIMALS[n])
  }
  const counted = items.filter((x): x is ItemResult => x.ok)
  const grade = counted.length ? GRADES[Math.max(...counted.map(x => GRADES.indexOf(x.grade)))] : null
  return { items, total, unknown, grade }
}
