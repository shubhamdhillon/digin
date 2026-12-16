/*
  The checks every row of the food list passes before it is loaded.
  A row that fails is held, with the reason, never loaded half-right:
  - rejected: the numbers can't be right as written.
  - look: they may be right, but a person should look first (a very rich dish).
  - follows: a name or portion whose food was held. It loads once the food does.
  Blank means unknown, never zero.
*/
import { BASES, GRADES, KINDS, LANGS, NUTRIENTS, PERS, PLACES, type Food, type FoodName, type FoodPortion } from './types.ts'

export type Raw = Record<string, string>
export type HoldKind = 'rejected' | 'look' | 'follows'
export interface Held { table: 'foods' | 'food_names' | 'food_portions'; line: number; id: string; kind: HoldKind; reasons: string[] }

export const FOOD_COLUMNS = [
  'id', 'name', 'name_local', 'kind', 'place', 'per', 'basis', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g',
  'added_sugar_g', 'sat_fat_g', 'sodium_mg', 'alcohol_g', 'caffeine_mg', 'g_per_ml', 'processing', 'source', 'grade', 'checked', 'note',
] as const
export const NAME_COLUMNS = ['food_id', 'name', 'lang'] as const
export const PORTION_COLUMNS = ['food_id', 'unit', 'label', 'amount', 'is_default', 'source', 'note'] as const

const MAX_KCAL = 900
const LOOK_DISH_KCAL = 600
const ATWATER_SLACK = 0.2
const ATWATER_FROM = 20
const MAX_PORTION = 1500

/* ---------- Reading one cell ---------- */

const blank = (v: string | undefined) => (v ?? '').trim() === ''
/** A number, null for blank, or undefined when it isn't a number at all */
export function num(v: string | undefined): number | null | undefined {
  if (blank(v)) return null
  const t = v!.trim()
  return /^-?(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : undefined
}
/** true/false, yes/no, 1/0 (spreadsheets write TRUE/FALSE); blank is false; undefined when it is something else */
export function bool(v: string | undefined): boolean | undefined {
  const t = (v ?? '').trim().toLowerCase()
  if (t === '' || t === 'false' || t === 'no' || t === '0' || t === 'n') return false
  if (t === 'true' || t === 'yes' || t === '1' || t === 'y') return true
  return undefined
}
const text = (v: string | undefined) => (blank(v) ? null : v!.trim())

/* ---------- One food ---------- */

/** Checks one foods.csv row. Returns the food when it can be loaded, and any reasons it can't. */
export function checkFood(r: Raw): { food?: Food; kind?: 'rejected' | 'look'; reasons: string[] } {
  const bad: string[] = []
  const look: string[] = []
  const id = text(r.id), name = text(r.name)
  if (!id) bad.push('id is blank')
  if (!name) bad.push('name is blank')
  const pick = <T extends string>(col: string, allowed: readonly T[], required: boolean, upper = false): T | null => {
    const v = text(r[col])
    if (!v) { if (required) bad.push(`${col} is blank`); return null }
    const t = (upper ? v.toUpperCase() : v.toLowerCase()) as T
    if (!allowed.includes(t)) { bad.push(`${col} “${v}” is not one of ${allowed.join(', ')}`); return null }
    return t
  }
  const kind = pick('kind', KINDS, true)
  const place = pick('place', PLACES, true)
  const per = pick('per', PERS, true)
  const basis = pick('basis', BASES, false)
  const grade = pick('grade', GRADES, true, true)
  const source = text(r.source)
  if (!source) bad.push('source is blank')

  const n = {} as Record<(typeof NUTRIENTS)[number], number | null>
  for (const k of NUTRIENTS) {
    const v = num(r[k])
    if (v === undefined) { bad.push(`${k} “${r[k]}” is not a number`); n[k] = null }
    else if (v !== null && v < 0) { bad.push(`${k} is below 0`); n[k] = null }
    else n[k] = v
  }
  const gPerMl = num(r.g_per_ml)
  if (gPerMl === undefined) bad.push(`g_per_ml “${r.g_per_ml}” is not a number`)
  else if (gPerMl !== null && !(gPerMl > 0 && gPerMl <= 3)) bad.push('g_per_ml must be more than 0 and at most 3')
  const processing = num(r.processing)
  if (processing === undefined || (processing !== null && ![1, 2, 3, 4].includes(processing))) bad.push(`processing “${r.processing}” must be 1, 2, 3 or 4`)
  const checked = bool(r.checked)
  if (checked === undefined) bad.push(`checked “${r.checked}” must be true or false`)

  // The rules on the numbers
  if (n.kcal !== null && n.kcal > MAX_KCAL) bad.push(`kcal ${n.kcal} is over ${MAX_KCAL}`)
  const parts = [n.protein_g, n.carbs_g, n.fat_g, n.fibre_g].filter((x): x is number => x !== null)
  const partSum = parts.reduce((s, x) => s + x, 0)
  if (partSum > 100) bad.push(`protein + carbs + fat + fibre is ${round1(partSum)} g, more than 100 g`)
  if (n.kcal !== null && n.kcal >= ATWATER_FROM && n.protein_g !== null && n.carbs_g !== null && n.fat_g !== null) {
    const est = 4 * n.protein_g + 4 * n.carbs_g + 9 * n.fat_g + 7 * (n.alcohol_g ?? 0)
    if (Math.abs(n.kcal - est) > ATWATER_SLACK * est) {
      bad.push(`kcal ${n.kcal} doesn't match its protein, carbs, fat${n.alcohol_g ? ' and alcohol' : ''} (${round1(est)}), more than 20% apart${n.alcohol_g === null ? '. If it has alcohol, fill in alcohol_g' : ''}`)
    }
  }
  if (kind === 'dish' && n.kcal !== null && n.kcal > LOOK_DISH_KCAL) look.push(`a dish at ${n.kcal} kcal per 100 ${per ?? 'g'} needs a look before it is loaded`)

  if (bad.length) return { kind: 'rejected', reasons: [...bad, ...look] }
  const food: Food = {
    id: id!, name: name!, name_local: text(r.name_local), kind: kind!, place: place!, per: per!, basis,
    ...n, g_per_ml: gPerMl ?? null, processing: (processing ?? null) as Food['processing'],
    source: source!, grade: grade!, checked: checked!, note: text(r.note),
  }
  if (look.length) return { food, kind: 'look', reasons: look }
  return { food, reasons: [] }
}

const round1 = (x: number) => Math.round(x * 10) / 10

/* ---------- The whole list ---------- */

export interface CheckResult {
  foods: Food[]
  names: FoodName[]
  portions: FoodPortion[]
  held: Held[]
  counts: Record<Held['table'], { read: number; passed: number; held: number }>
}

export function checkAll(
  foodRows: { line: number; values: Raw }[],
  nameRows: { line: number; values: Raw }[],
  portionRows: { line: number; values: Raw }[],
): CheckResult {
  const held: Held[] = []
  const hold = (table: Held['table'], line: number, id: string, kind: HoldKind, reasons: string[]) => held.push({ table, line, id, kind, reasons })

  // Foods
  const foods = new Map<string, { food: Food; line: number }>()
  const seen = new Set<string>()
  for (const { line, values } of foodRows) {
    const id = (values.id ?? '').trim()
    if (id && seen.has(id)) { hold('foods', line, id, 'rejected', ['the same id appears earlier in foods.csv']); continue }
    if (id) seen.add(id)
    const res = checkFood(values)
    if (res.kind) hold('foods', line, id || '(no id)', res.kind, res.reasons)
    else foods.set(res.food!.id, { food: res.food!, line })
  }
  const heldFood = (id: string) => seen.has(id) && !foods.has(id)

  // Names
  const names: { name: FoodName; line: number }[] = []
  const nameKeys = new Set<string>()
  for (const { line, values } of nameRows) {
    const foodId = (values.food_id ?? '').trim()
    const reasons: string[] = []
    const name = text(values.name)
    const lang = (values.lang ?? '').trim().toLowerCase()
    if (!foodId) reasons.push('food_id is blank')
    else if (!seen.has(foodId)) reasons.push(`no food with id “${foodId}”`)
    if (!name) reasons.push('name is blank')
    if (!LANGS.includes(lang as FoodName['lang'])) reasons.push(`lang “${values.lang ?? ''}” is not one of ${LANGS.join(', ')}`)
    const key = `${foodId}\u0000${(name ?? '').toLowerCase()}`
    if (name && nameKeys.has(key)) reasons.push('the same name appears earlier for this food')
    if (reasons.length) { hold('food_names', line, foodId || '(no food_id)', 'rejected', reasons); continue }
    nameKeys.add(key)
    if (heldFood(foodId)) { hold('food_names', line, foodId, 'follows', ['its food was held']); continue }
    names.push({ name: { food_id: foodId, name: name!, lang: lang as FoodName['lang'] }, line })
  }

  // Portions
  const portions: { portion: FoodPortion; line: number }[] = []
  const hasDefault = new Set<string>()
  for (const { line, values } of portionRows) {
    const foodId = (values.food_id ?? '').trim()
    const reasons: string[] = []
    const unit = text(values.unit), label = text(values.label)
    const amount = num(values.amount)
    const isDefault = bool(values.is_default)
    if (!foodId) reasons.push('food_id is blank')
    else if (!seen.has(foodId)) reasons.push(`no food with id “${foodId}”`)
    if (!unit) reasons.push('unit is blank')
    if (!label) reasons.push('label is blank')
    if (amount === undefined) reasons.push(`amount “${values.amount}” is not a number`)
    else if (amount === null) reasons.push('amount is blank')
    else if (!(amount > 0 && amount < MAX_PORTION)) reasons.push(`amount ${amount} must be more than 0 and under ${MAX_PORTION}`)
    if (isDefault === undefined) reasons.push(`is_default “${values.is_default}” must be true or false`)
    if (isDefault && hasDefault.has(foodId)) reasons.push('this food already has a default portion')
    if (reasons.length) { hold('food_portions', line, foodId || '(no food_id)', 'rejected', reasons); continue }
    if (isDefault) hasDefault.add(foodId)
    if (heldFood(foodId)) { hold('food_portions', line, foodId, 'follows', ['its food was held']); continue }
    portions.push({ portion: { food_id: foodId, unit: unit!, label: label!, amount: amount!, is_default: isDefault!, source: text(values.source), note: text(values.note) }, line })
  }

  // Every food needs a name and a default portion; one without takes its names and portions with it
  for (const [id, { line }] of [...foods]) {
    const missing: string[] = []
    if (!names.some(x => x.name.food_id === id)) missing.push('it has no name in food_names.csv')
    if (!portions.some(x => x.portion.food_id === id && x.portion.is_default)) missing.push('it has no default portion in food_portions.csv')
    if (!missing.length) continue
    foods.delete(id)
    hold('foods', line, id, 'rejected', missing)
    for (let k = names.length - 1; k >= 0; k--) if (names[k].name.food_id === id) { hold('food_names', names[k].line, id, 'follows', ['its food was held']); names.splice(k, 1) }
    for (let k = portions.length - 1; k >= 0; k--) if (portions[k].portion.food_id === id) { hold('food_portions', portions[k].line, id, 'follows', ['its food was held']); portions.splice(k, 1) }
  }

  const count = (table: Held['table'], read: number, passed: number) => ({ read, passed, held: held.filter(h => h.table === table).length })
  held.sort((a, b) => a.table.localeCompare(b.table) || a.line - b.line)
  return {
    foods: [...foods.values()].map(x => x.food),
    names: names.map(x => x.name),
    portions: portions.map(x => x.portion),
    held,
    counts: {
      foods: count('foods', foodRows.length, foods.size),
      food_names: count('food_names', nameRows.length, names.length),
      food_portions: count('food_portions', portionRows.length, portions.length),
    },
  }
}
