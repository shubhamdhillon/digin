/*
  A meal as a list of rows, and the one way its calories are added up.
  The sheet, the tile, the day sheet and the day maths all use mealTotal, so
  every number he sees is the same number, and it always adds up:

    total = plan part + added rows
    plan part = the plan's calories − crossed-out lines (never below 0),
                or 0 when none of the plan was eaten ("Something else", or every line crossed out)

  A crossed-out line is never his to fix: if its read gives up, it counts as its share
  of the meal (the plan's calories ÷ its number of lines, with "~") until the real number arrives.

  A row with no number yet counts as nothing, and says so ("Calculating calories"
  or "Needs calories"). Every row is whole calories, so the rows add up to the total.
  No React and no network here.
*/
import type { FoodCat, ItemKcal, Journal, MealItem, MealLog } from './log'
import type { MealPlan } from './plan'
import { newId } from './merge'

/* ---------- Rows ---------- */

/** "Canteen rice (250–300 ml)" → name "Canteen rice", amount "250–300 ml". Anything else is all name. */
export function splitItem(text: string): { name: string; amount?: string } {
  const m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(text.trim())
  if (m && m[1].trim() && m[2].trim()) return { name: m[1].trim(), amount: m[2].trim() }
  return { name: text.trim() }
}

const cap = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t)

/** What a row is called, and the amount under it (plan lines only, for now). */
export function rowName(r: MealItem): string {
  if (r.plan) return splitItem(r.text).name
  return r.name ?? (cap(r.text.trim()) || 'Voice note')
}
export const rowAmount = (r: MealItem) => (r.plan ? splitItem(r.text).amount : undefined)

/** The plan's lines as rows. */
export const plannedRows = (m: Pick<MealPlan, 'items'>): MealItem[] =>
  m.items.map((text, i) => ({ id: `p${i}`, text, plan: true }))

/** The rows in the order they're shown: his version of a plan line takes that line's place,
    and the line itself is hidden, unless keep() says it still needs showing. With the plan off, only his rows. */
export function inPlace(rows: MealItem[], planOff: boolean, keep: (line: MealItem) => boolean = () => false): MealItem[] {
  const mine = rows.filter(r => !r.plan)
  if (planOff) return mine
  const lines = new Set(rows.filter(r => r.plan).map(r => r.id))
  const out: MealItem[] = []
  for (const r of rows.filter(x => x.plan)) {
    const versions = mine.filter(x => x.for === r.id)
    if (!versions.length || keep(r)) out.push(r)
    out.push(...versions)
  }
  return [...out, ...mine.filter(x => !x.for || !lines.has(x.for))]
}

/** He changed a plan line's words: the line is struck, and his version (read for calories) takes its place. */
export function editLine(rows: MealItem[], lineId: string, words: string, now = Date.now()): { rows: MealItem[]; version?: MealItem } {
  const line = rows.find(r => r.id === lineId)
  const text = words.trim()
  if (!line?.plan || !text || text === line.text.trim()) return { rows }
  const version: MealItem = { id: newId(), text, for: lineId, pending: { id: newId(), since: now } }
  const out = rows.flatMap(r => (r.id === lineId ? [{ ...bareRow(r), struck: now }, version] : [r]))
  return { rows: out, version }
}

/** The plan's line back as it was: his versions of it go, and it's no longer struck. */
export function putBack(rows: MealItem[], lineId: string): MealItem[] {
  return rows.filter(r => r.for !== lineId).map(r => (r.id === lineId ? bareRow(r) : r))
}

/** A row without its number or strike, so it can be read (or entered) again. */
export function bareRow(r: MealItem): MealItem {
  const { kcal: _k, own: _o, pending: _p, struck: _s, ...rest } = r
  return rest
}

/** The key a plan line's calories are kept under: its words, in lower case, single-spaced. */
export const itemKey = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ')

/* ---------- Reading a log ---------- */

export interface MealView { rows: MealItem[]; planKcal: number; planOff: boolean }

/** Any meal log, old or new, as rows. Nothing logged (or skipped): the plan. */
export function readMeal(m: Pick<MealPlan, 'items' | 'kcal'>, l?: MealLog): MealView {
  if (!l || l.status === 'skip') return { rows: plannedRows(m), planKcal: m.kcal, planOff: false }
  if (l.rows) return { rows: l.rows, planKcal: l.planKcal ?? m.kcal, planOff: !!l.planOff }
  if (l.status === 'done') return { rows: plannedRows(m), planKcal: m.kcal, planOff: false }
  // An old "had something else": none of the plan, and what he had instead
  const stuck = !!l.pending?.stuck
  const base = { cat: l.cat, ...(l.pending ? { pending: l.pending } : {}) }
  const added: MealItem[] = !l.pending && l.items && l.items.length > 1
    ? l.items.map((x, k) => ({ id: `old${k}`, text: x.name, name: x.name, kcal: Math.round(x.kcal), cat: l.cat }))
    : [{
      id: 'old0', text: l.text ?? l.name ?? '', ...(l.name ? { name: l.name } : {}), ...base,
      // The assumed number old logs kept on food that couldn't be read is not a real number
      ...(l.kcal !== undefined && !stuck && !l.pending ? { kcal: Math.round(l.kcal) } : {}),
    }]
  return { rows: [...plannedRows(m), ...added], planKcal: m.kcal, planOff: true }
}

/* ---------- Adding up ---------- */

export interface Total {
  kcal: number
  approx: boolean        // an estimate is part of it: shown with "~"
  calculating: number    // rows still being read
  needs: number          // rows that need calories
  empty: boolean         // nothing on the list to count
}

/** Plan lines crossed out before they were known take their number from the kept list. */
export function withKept(rows: MealItem[], kept?: Record<string, ItemKcal>): MealItem[] {
  if (!kept) return rows
  return rows.map(r => {
    if (!r.plan || !r.struck || r.kcal !== undefined || r.pending) return r
    const k = kept[itemKey(r.text)]
    if (!k) return r
    return k.kcal !== undefined ? { ...r, kcal: k.kcal } : k.pending ? { ...r, pending: k.pending } : r
  })
}

/** Which rows count: planned lines he ate are part of the plan's number, not added on their own. */
export function counted(v: Pick<MealView, 'rows' | 'planOff'>): { eaten: MealItem[]; struck: MealItem[]; added: MealItem[] } {
  const planned = v.planOff ? [] : v.rows.filter(r => r.plan)
  const struck = planned.filter(r => r.struck)
  const allStruck = planned.length > 0 && struck.length === planned.length
  return {
    eaten: [...planned.filter(r => !r.struck), ...v.rows.filter(r => !r.plan)],
    // With none of the plan eaten, the plan part is 0, so crossed-out lines don't need numbers
    struck: allStruck ? [] : struck,
    added: v.rows.filter(r => !r.plan),
  }
}

/** known: has its number. calculating: being read, or about to be. share: a plan line whose read gave up.
    needs: his food that couldn't be read. Only his food ever needs calories. */
export type RowState = 'known' | 'calculating' | 'share' | 'needs'
const state = (r: MealItem): RowState =>
  r.kcal !== undefined ? 'known'
  : r.pending?.stuck ? (r.plan ? 'share' : 'needs')
  : r.pending || r.plan ? 'calculating'   // a crossed-out line's read starts as it's logged or saved
  : 'needs'

/** A plan line's share of the meal: the plan's calories over its number of lines, whole calories. */
export const lineShare = (v: Pick<MealView, 'rows' | 'planKcal'>) => {
  const n = v.rows.filter(r => r.plan).length
  return n ? Math.round(v.planKcal / n) : 0
}

export function mealTotal(v: MealView): Total {
  const { struck, added } = counted(v)
  const planned = v.planOff ? [] : v.rows.filter(r => r.plan)
  const noPlan = v.planOff || (planned.length > 0 && planned.every(r => r.struck))
  const share = lineShare(v)
  const minus = struck.reduce((s, r) => s + (r.kcal ?? (state(r) === 'share' ? share : 0)), 0)
  const plus = added.reduce((s, r) => s + (r.kcal ?? 0), 0)
  const planPart = noPlan ? 0 : Math.max(0, Math.round(v.planKcal) - minus)
  const used = [...struck, ...added]
  return {
    kcal: planPart + plus,
    approx: used.some(r => (r.kcal !== undefined && !r.own) || state(r) === 'share'),
    calculating: used.filter(r => state(r) === 'calculating').length,
    needs: used.filter(r => state(r) === 'needs').length,
    empty: v.planOff && added.length === 0,
  }
}
export const rowState = state

export const fmtKcal = (t: Pick<Total, 'kcal' | 'approx'>) => `${t.approx ? '~' : ''}${t.kcal.toLocaleString('en-IN')}`
export const needsLine = (n: number) => `${n} ${n === 1 ? 'item needs' : 'items need'} calories`

/** The status line on a tile and in the day sheet, for a meal he ate. */
export function eatenLine(t: Total): { text: string; tone?: 'busy' | 'needs' } {
  if (t.needs) return { text: 'Needs calories', tone: 'needs' }
  if (t.calculating) return { text: 'Calculating calories', tone: 'busy' }
  return { text: `${fmtKcal(t)} cal` }
}

/** What he actually ate, short: the first two things, without brackets. */
export function eatenDish(v: MealView): string {
  return inPlace(v.rows, v.planOff).filter(r => !r.plan || !r.struck).map(rowName).map(n => n.replace(/\s*\([^)]*\)/g, '').trim()).filter(Boolean).slice(0, 2).join(', ')
}

/** A row's second line: his offline food waits for the internet, his food that couldn't be read
    needs calories, and otherwise the amount (plan lines only, for now). */
export function rowNote(r: MealItem, online: boolean): { text: string; tone?: 'needs' | 'wait' } | null {
  const s = state(r)
  if (!r.plan && s === 'needs') return { text: 'Needs calories', tone: 'needs' }
  if (r.pending && !r.pending.stuck && !online) return { text: 'Waiting for internet', tone: 'wait' }
  const amount = rowAmount(r)
  return amount ? { text: amount } : null
}

/* ---------- The reader's answer ---------- */

export interface Read { name?: string; heard?: string; cat: FoodCat; items: { name: string; kcal: number }[]; kcal: number }

/** A read row: one food keeps his words; several foods each become their own row.
    A plan line is never split: it takes the whole number. */
export function rowsFromRead(r: MealItem, read: Read): MealItem[] {
  const strip = ({ pending: _p, own: _o, ...rest }: MealItem) => rest
  const sum = read.items.length ? read.items.reduce((s, i) => s + Math.round(i.kcal), 0) : Math.round(read.kcal)
  if (r.plan) return [{ ...strip(r), kcal: sum }]
  if (read.items.length <= 1) {
    return [{ ...strip(r), text: r.text || read.heard || '', name: read.items[0]?.name ?? read.name, kcal: sum, cat: read.cat }]
  }
  return read.items.map((i, k) => ({
    id: k === 0 ? r.id : newId(), text: i.name, name: i.name, kcal: Math.round(i.kcal), cat: read.cat, ...(r.for ? { for: r.for } : {}),
  }))
}

/* ---------- Plan lines' kept calories ---------- */

/** Starts reading a plan line's calories, unless they're known or on their way. */
export function askItemKcal(j: Journal, text: string, now = Date.now(), later = false): Journal {
  const key = itemKey(text)
  if (j.itemKcal?.[key]) return j
  return { ...j, itemKcal: { ...j.itemKcal, [key]: { pending: { id: newId(), since: now, ...(later ? { after: now + LINE_DELAY } : {}) } } } }
}

/** A changed line's own read waits this long behind his version's, so the two don't hit the reader's limit together. */
export const LINE_DELAY = 4000

/** Crossed-out lines take their number (or the read under way) from the kept list, starting one if needed. */
export function linkStruck(j: Journal, v: Pick<MealView, 'rows' | 'planOff'>): { j: Journal; rows: MealItem[] } {
  const need = new Set(counted(v).struck.filter(r => r.kcal === undefined && !r.pending).map(r => r.id))
  let next = j
  const rows = v.rows.map(r => {
    if (!need.has(r.id)) return r
    next = askItemKcal(next, r.text, Date.now(), v.rows.some(x => x.for === r.id))
    return withKept([r], next.itemKcal)[0]
  })
  return { j: next, rows }
}

/** Has anything changed from the plan? */
export const changed = (v: Pick<MealView, 'rows' | 'planOff'>) => v.planOff || v.rows.some(r => !r.plan || r.struck)
