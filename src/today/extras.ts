/*
  Extras: food on top of the plan, shown and changed like a meal with no plan.

  In the day log they stay Extra (log.ts), so syncing and merging are unchanged. The Extras sheet turns
  them into rows (MealItem), changes them with the same rules as a meal's added food (edit.ts: his own
  number with "210 cal", remembered food with no read, otherwise a read), and writes them back here.
  A row still being read keeps its pending read, and the queue (useFoodQueue) finishes it as before.
  No React and no network here.
*/
import type { DayLog, Extra, Journal, MealItem } from './log'
import { catOf, SIZES } from './food'
import { mealTotal, rowName, type Total } from './meal'
import { addFood, changeWords, type Change } from './edit'
import { lessonOf, remember, used } from './foods'
import { removeRow, restoreRow, type Removed } from './meal'
import { newId } from './merge'

/** Suggestions and counts for the Extras sheet are kept under this name, like a meal's id */
export const EXTRAS = 'extras'

/** An extra as a row */
export function extraRow(x: Extra, i = 0): MealItem {
  const r: MealItem = { id: x.id ?? `x${x.at}-${i}`, text: x.text ?? '', cat: x.cat }
  if (x.name) r.name = x.name
  if (x.kcal !== undefined && !x.pending) r.kcal = x.kcal
  if (x.own) r.own = true
  if (x.pending) r.pending = x.pending
  if (x.items && x.items.length > 1) r.parts = x.items
  if (x.x !== undefined) r.x = x.x
  if (x.unit !== undefined) r.unit = x.unit
  return r
}

/** A row back as an extra. was: the extra it came from (none for new food); at: when new food was eaten. */
export function rowExtra(r: MealItem, was: Extra | undefined, at: number): Extra {
  const out: Extra = { ...(was ?? { at }), id: r.id, cat: r.cat ?? was?.cat ?? 'other' }
  delete out.kcal; delete out.own; delete out.pending; delete out.name; delete out.items; delete out.x; delete out.unit
  if (r.text || was?.text !== undefined) out.text = r.text
  // New words: no longer an old quick pick
  if (r.text !== (was?.text ?? '')) delete out.size
  if (r.name) out.name = r.name
  if (r.kcal !== undefined) out.kcal = r.kcal
  if (r.own) out.own = true
  if (r.pending) out.pending = r.pending
  if (r.parts) out.items = r.parts
  if (r.x !== undefined) out.x = r.x
  if (r.unit !== undefined) out.unit = r.unit
  return out
}

/** The day's extras as rows */
export const extraRows = (d: Pick<DayLog, 'extras'>): MealItem[] => d.extras.map(extraRow)

/** Rows back into the day: each keeps what it was (when it was eaten, its size); new rows are eaten at `at` */
export function withRows(d: DayLog, rows: MealItem[], at: number): DayLog {
  const was = new Map(d.extras.map((x, i) => [extraRow(x, i).id, x]))
  return { ...d, extras: rows.map(r => rowExtra(r, was.get(r.id), at)) }
}

/** What a row is called. An old quick pick has no words: its group and size, like "Sweets, a normal plate". */
export function extraName(r: MealItem, x?: Extra): string {
  if (x && !x.text && !x.name && !x.pending) {
    const size = SIZES[x.size ?? 1]?.label.toLowerCase() ?? ''
    return size ? `${catOf(x.cat).label}, ${size}` : catOf(x.cat).label
  }
  return rowName(r)
}

/** The extras' total: the same sum as a meal with no plan (food that needs calories counts as nothing) */
export function extrasTotal(rows: MealItem[], now = Date.now()): Total {
  return mealTotal({ rows, planOff: true, planKcal: 0 }, now)
}

/** A removed extra, kept for Undo: its row and place, and the extra itself (so it keeps when it was eaten) */
export interface GoneExtra extends Removed { extra?: Extra }
/** What a change did to the journal: the rows saved into the day, his own numbers remembered */
export interface ExtrasStep { j: Journal; gone?: GoneExtra; added?: MealItem }

function save(j: Journal, key: string, c: Change, at: number): ExtrasStep {
  const day = j.days[key] ?? { meals: {}, water: 0, extras: [], walks: [] }
  let next: Journal = { ...j, days: { ...j.days, [key]: withRows(day, c.rows, at) } }
  if (c.learn) { const l = lessonOf(c.learn); if (l) next = remember(next, l) }
  const extra = c.gone ? day.extras.find((x, i) => extraRow(x, i).id === c.gone!.row.id) : undefined
  return { j: next, ...(c.gone ? { gone: { ...c.gone, ...(extra ? { extra } : {}) } } : {}) }
}

/** Food he sent: a row at once, with his own number, a remembered one, or a read the queue finishes */
export function addExtra(j: Journal, key: string, typed: string, at: number, now = Date.now()): ExtrasStep {
  const c = addFood(j, extraRows(j.days[key] ?? { extras: [] }), typed)
  const out = save(j, key, c, at)
  const row = c.rows[c.rows.length - 1]
  return { ...out, j: row.text ? used(out.j, row.text, EXTRAS, now) : out.j, added: row }
}

/** He changed a row's words (or cleared them: the cross) */
export function changeExtra(j: Journal, key: string, id: string, typed: string, at: number): ExtrasStep {
  return save(j, key, changeWords(j, extraRows(j.days[key] ?? { extras: [] }), id, typed), at)
}

/** The cross: the row goes, kept for Undo */
export function removeExtra(j: Journal, key: string, id: string, at: number): ExtrasStep {
  const out = removeRow(extraRows(j.days[key] ?? { extras: [] }), id)
  return save(j, key, { rows: out.rows, ...(out.gone ? { gone: out.gone } : {}) }, at)
}

/** Undo: the extra back where it was, as it was */
export function undoExtra(j: Journal, key: string, g: GoneExtra, at: number): Journal {
  const day = j.days[key] ?? { meals: {}, water: 0, extras: [], walks: [] }
  if (!g.extra) return save(j, key, { rows: restoreRow(extraRows(day), g) }, at).j
  if (day.extras.some((x, i) => extraRow(x, i).id === g.row.id)) return j
  const extras = [...day.extras]
  extras.splice(Math.min(g.idx, extras.length), 0, g.extra)
  return { ...j, days: { ...j.days, [key]: { ...day, extras } } }
}

/** "I'll eat it" from Can I eat this: a row with its number already in */
export function eatAsked(j: Journal, key: string, a: { words: string; kcal: number; own: boolean; parts?: { name: string; kcal: number }[]; cat?: Extra['cat'] }, at: number, now = Date.now()): Journal {
  const day = j.days[key] ?? { meals: {}, water: 0, extras: [], walks: [] }
  const row: MealItem = {
    id: newId(), text: a.words, kcal: a.kcal,
    ...(a.own ? { own: true as const } : {}), ...(a.parts && a.parts.length > 1 ? { parts: a.parts } : {}), cat: a.cat ?? 'other',
  }
  const next: Journal = { ...j, days: { ...j.days, [key]: { ...day, extras: [...day.extras, rowExtra(row, undefined, at)] } } }
  return used(next, a.words, EXTRAS, now)
}

/** One way to write a food's number: "~175 cal" from the reader, "210 cal" when he gave it */
export const kcalText = (kcal: number, own?: boolean) => `${own ? '' : '~'}${Math.round(kcal).toLocaleString('en-IN')} cal`

/** An extra's status, on its tile and in the day sheet */
export function extraLine(x: Extra): { text: string; tone?: 'busy' | 'needs' } {
  if (x.pending?.stuck) return { text: 'Needs calories', tone: 'needs' }
  if (x.pending) return { text: 'Calculating calories', tone: 'busy' }
  if (x.kcal !== undefined) return { text: kcalText(x.kcal, x.own) }
  return { text: SIZES[x.size ?? 1]?.label ?? '' }
}

/** What an extra is called on its tile and in the day sheet: short, without brackets */
export const extraShort = (x: Extra, i = 0) => extraName(extraRow(x, i), x).replace(/\s*\([^)]*\)/g, '').trim()
