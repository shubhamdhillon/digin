/*
  A meal as a list of rows, and the one way its calories are added up.
  The sheet, the tile, the day sheet and the day maths all use mealTotal, so
  every number he sees is the same number, and it always adds up:

    total = plan part + added rows
    plan part = the plan's calories − crossed-out lines (never below 0),
                or 0 when none of the plan was eaten ("Something else", or every line crossed out)

  A crossed-out line is never his to fix: if its read gives up, it counts as its share
  of the meal (the plan's calories ÷ its number of lines, with "~") until the real number arrives.

  His version of a plan line (new words, or a new amount) counts as the line it replaces until
  its own number is known: then the total changes once, to the new number. It never drops and jumps back.

  A row with no number yet counts as nothing, and says so ("Calculating calories"
  or "Needs calories"). Every row is whole calories, so the rows add up to the total.
  No React and no network here.
*/
import type { FoodCat, ItemKcal, Journal, MealItem, MealLog } from './log'
import type { MealPlan } from './plan'
import { newId } from './merge'
import { countOf, portionNote, scaled } from './amount'

/* ---------- Rows ---------- */

/** "Canteen rice (250–300 ml)" → name "Canteen rice", amount "250–300 ml". Anything else is all name. */
export function splitItem(text: string): { name: string; amount?: string } {
  const m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(text.trim())
  if (m && m[1].trim() && m[2].trim()) return { name: m[1].trim(), amount: m[2].trim() }
  return { name: text.trim() }
}

const cap = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t)

/** What a row is called: a plan line's name (its amount goes under it), or his own words.
    A version of a plan line made with the amount control reads like the line. */
export function rowName(r: MealItem): string {
  if (r.plan || r.ofLine) return splitItem(r.text).name
  return cap(r.text.trim()) || r.name || (r.pending?.voice ? 'Voice note' : 'Food')
}
/** The line under the name: a plan line's amount, and a portion other than one */
export function rowAmount(r: MealItem): string | undefined {
  const parts = [r.plan || r.ofLine ? splitItem(r.text).amount : undefined, countOf(r.text) ? undefined : portionNote(r.x)].filter(Boolean)
  return parts.length ? parts.join(' · ') : undefined
}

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

/** A removed row and where it was, so Undo can put it back in its place */
export interface Removed { row: MealItem; idx: number }

/** Removes his row (or his version of a plan line: the line stays struck, and shows again) */
export function removeRow(rows: MealItem[], id: string): { rows: MealItem[]; gone?: Removed } {
  const idx = rows.findIndex(r => r.id === id)
  if (idx < 0 || rows[idx].plan) return { rows }
  return { rows: rows.filter(r => r.id !== id), gone: { row: rows[idx], idx } }
}
/** Undo: the row back where it was, as it was */
export function restoreRow(rows: MealItem[], g: Removed): MealItem[] {
  if (rows.some(r => r.id === g.row.id)) return rows
  const next = [...rows]
  next.splice(Math.min(g.idx, next.length), 0, g.row)
  return next
}

/** A row without its number or strike, so it can be read (or entered) again. */
export function bareRow(r: MealItem): MealItem {
  const { kcal: _k, own: _o, pending: _p, struck: _s, parts: _b, unit: _u, ...rest } = r
  return rest
}

/**
 * A new amount for a row, with no read.
 * Count (words start with a number of things): n replaces the number in the words. Otherwise x is the portion.
 * His own food: the number scales from the number for one (or one portion) at once, or when it arrives.
 * A plan line: becomes his version in the line's place, its number the line's times the amount.
 * Back to the plan's own amount: the line comes back as it was.
 */
export function setAmount(rows: MealItem[], id: string, amount: number, now = Date.now()): MealItem[] {
  const r = rows.find(x => x.id === id)
  if (!r) return rows
  const line = r.plan ? r : r.ofLine ? rows.find(x => x.id === r.for) : undefined
  if (line) {
    const c = countOf(line.text)
    const x = c ? amount / c.n : amount
    if (x === 1) return putBack(rows, line.id)
    const text = c ? `${amount} ${c.rest}` : line.text
    const version: MealItem = { id: r.ofLine ? r.id : newId(), text, for: line.id, ofLine: true, x }
    const without = rows.filter(v => v.for !== line.id || v.id === version.id)
    if (r.ofLine) return without.map(v => (v.id === r.id ? version : v))
    return without.flatMap(v => (v.id === line.id ? [{ ...bareRow(v), struck: line.struck ?? now }, version] : [v]))
  }
  const c = countOf(r.text)
  const next: MealItem = c ? { ...r, text: `${amount} ${c.rest}` } : { ...r, x: amount === 1 ? undefined : amount }
  if (!c && next.x === undefined) delete next.x
  // The number for one (or one portion): kept, or worked out from the number it has now.
  // Not known yet: it follows the amount when it arrives (rowsFromRead).
  if (next.unit === undefined && r.kcal !== undefined) next.unit = r.kcal / (c ? c.n : (r.x ?? 1))
  if (next.unit !== undefined) next.kcal = scaled(next.unit, amount)
  return rows.map(x => (x.id === id ? next : x))
}

/** The amount a row shows: its count, or its portion (a plan line's version: the portion of the line) */
export function amountOf(r: MealItem): { count: number } | { portion: number } {
  const c = countOf(r.text)
  return c ? { count: c.n } : { portion: r.x ?? 1 }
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

/** Versions made with the amount control take their number from the line: the line's times the amount.
    While the line's read has given up, from its share (an estimate). Until then, they have no number. */
export function settle(v: MealView): MealItem[] {
  const share = lineShare(v)
  return v.rows.map(r => {
    if (!r.ofLine || r.kcal !== undefined) return r
    const line = v.rows.find(x => x.id === r.for)
    const base = line?.kcal ?? (line && state(line) === 'share' ? share : undefined)
    return base === undefined ? r : { ...r, kcal: scaled(base, r.x ?? 1) }
  })
}

export function mealTotal(v0: MealView): Total {
  const v = { ...v0, rows: settle(v0) }
  const { struck, added } = counted(v)
  const planned = v.planOff ? [] : v.rows.filter(r => r.plan)
  // A line he replaced stands in for his version until both numbers are known (the line's share counts as known):
  // then the total changes once. No drop, no jump.
  const lineKnown = (l: MealItem) => l.kcal !== undefined || state(l) === 'share'
  const standing = new Set(v.planOff ? [] : planned.filter(l => {
    const versions = added.filter(r => r.for === l.id)
    return versions.length > 0 && (versions.some(r => r.kcal === undefined) || !lineKnown(l))
  }).map(l => l.id))
  const out = (r: MealItem) => r.struck && !standing.has(r.id)
  const noPlan = v.planOff || (planned.length > 0 && planned.every(out))
  const share = lineShare(v)
  const minusRows = noPlan ? [] : struck.filter(out)
  const plusRows = added.filter(r => !(r.for && standing.has(r.for)))
  const minus = minusRows.reduce((s, r) => s + (r.kcal ?? (state(r) === 'share' ? share : 0)), 0)
  const plus = plusRows.reduce((s, r) => s + (r.kcal ?? 0), 0)
  const planPart = noPlan ? 0 : Math.max(0, Math.round(v.planKcal) - minus)
  const known = [...minusRows, ...plusRows]
  return {
    kcal: planPart + plus,
    approx: known.some(r => (r.kcal !== undefined && !r.own) || state(r) === 'share'),
    calculating: [...(noPlan ? [] : struck), ...added].filter(r => rowState(r) === 'calculating').length,
    needs: added.filter(r => rowState(r) === 'needs').length,
    empty: v.planOff && added.length === 0,
  }
}
/** A row's state. A version made with the amount control is calculating until the line's number is known. */
export const rowState = (r: MealItem): RowState => (r.ofLine && r.kcal === undefined ? 'calculating' : state(r))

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

/** Still being read this long after he sent it: the row says he can log now. */
export const SLOW_MS = 8000
/** Nothing special for the first second of a read: a number that comes that fast just appears. */
export const QUIET_MS = 1000

/** A row's second line: his offline food waits for the internet, his food that couldn't be read
    needs calories, a slow read says he can log now, and otherwise the amount. */
export function rowNote(r: MealItem, online: boolean, now = Date.now()): { text: string; tone?: 'needs' | 'wait' | 'quiet' } | null {
  const s = rowState(r)
  if (!r.plan && s === 'needs') return { text: 'Needs calories', tone: 'needs' }
  if (r.pending && !r.pending.stuck && !online) return { text: 'Waiting for internet', tone: 'wait' }
  if (!r.plan && r.pending && !r.pending.stuck && now - r.pending.since >= SLOW_MS) return { text: 'Taking longer. You can log now.', tone: 'wait' }
  const amount = rowAmount(r)
  if (amount) return { text: amount }
  // One send with several foods: their names, quietly
  return r.parts && r.parts.length > 1 ? { text: r.parts.map(p => p.name).join(', '), tone: 'quiet' } : null
}

/** Whether the row's spinner shows yet: only after the first second of a read */
export const spinning = (r: MealItem, now = Date.now()) =>
  rowState(r) === 'calculating' && (!r.pending || now - r.pending.since >= QUIET_MS)

/* ---------- The reader's answer ---------- */

export interface Read { name?: string; heard?: string; cat: FoodCat; items: { name: string; kcal: number }[]; kcal: number }

/** A read row: one row in his words, with one number (the sum of the foods found).
    Several foods are kept as its breakdown, shown when the row is opened.
    asked: the words that were read. If he has changed the amount since, the number follows it.
    Always a list, so rows saved split by older versions can still be read the same way. */
export function rowsFromRead(r: MealItem, read: Read, asked = r.text): MealItem[] {
  const strip = ({ pending: _p, own: _o, ...rest }: MealItem) => rest
  const sum = read.items.length ? read.items.reduce((s, i) => s + Math.round(i.kcal), 0) : Math.round(read.kcal)
  if (r.plan) return [{ ...strip(r), kcal: sum }]
  const text = r.text || read.heard || ''
  const was = countOf(asked || text), now = countOf(text)
  const unit = was && now ? sum / was.n : sum
  const kcal = now && was ? scaled(unit, now.n) : r.x ? scaled(sum, r.x) : sum
  const out: MealItem = { ...strip(r), text, kcal, cat: read.cat }
  const name = read.items.length === 1 ? read.items[0].name : read.name
  if (name) out.name = name
  if (read.items.length > 1) out.parts = read.items.map(i => ({ name: i.name, kcal: Math.round(i.kcal) }))
  else delete out.parts
  if (kcal !== sum || was) out.unit = unit
  return [out]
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
    next = askItemKcal(next, r.text, Date.now(), v.rows.some(x => x.for === r.id && !!x.pending))
    return withKept([r], next.itemKcal)[0]
  })
  return { j: next, rows }
}

/** "Something else" (old drafts and logs, and the night question) is shown as every plan line crossed out. */
export function struckAll(v: Pick<MealView, 'rows' | 'planOff'>, now = Date.now()): Pick<MealView, 'rows' | 'planOff'> {
  if (!v.planOff) return v
  return { rows: v.rows.map(r => (r.plan && !r.struck ? { ...r, struck: now } : r)), planOff: false }
}

/** Every plan line crossed out and nothing added: there's nothing to log */
export const nothingToLog = (v: Pick<MealView, 'rows' | 'planOff'>) => {
  const planned = v.planOff ? [] : v.rows.filter(r => r.plan)
  return !v.rows.some(r => !r.plan) && (v.planOff || (planned.length > 0 && planned.every(r => r.struck)))
}

/** The main button: what it does, and the total inside it */
export function mainLabel(v: MealView, t: Total): string {
  if (nothingToLog(v)) return 'Nothing to log'
  const what = changed(v) ? 'Log with changes' : 'Ate this'
  return `${what} · ${fmtKcal(t)} cal${t.calculating > 0 ? ' so far' : ''}`
}

/** The line above the main button while food needs calories */
export const needsHint = (n: number) => `${needsLine(n)}. ${n === 1 ? 'Tap it' : 'Tap them'} to add them.`

/** Has anything changed from the plan? */
export const changed = (v: Pick<MealView, 'rows' | 'planOff'>) => v.planOff || v.rows.some(r => !r.plan || r.struck)
