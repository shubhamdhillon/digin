/*
  What he types into the meal sheet's one field, turned into rows.

  - Words ending in a number and cal, kcal or calories ("protein bar 210 cal") give the row his own
    number: no read, and the calories part is taken off the words.
  - A change to the count only ("3 whole eggs" → "2 whole eggs") scales the number it has, with no read.
  - Words he has had before take their remembered number (foods.ts). Only new words are read.
  - No words at all: the same as the cross (a plan line is struck, his row removed with Undo).
  Works the same for plan lines and his own rows. No React and no network here: the sheet starts
  the reads and saves what comes back from here.
*/
import type { Journal, MealItem } from './log'
import { newId } from './merge'
import { countOf, ownKcal } from './amount'
import { lookup } from './foods'
import { bareRow, putBack, removeRow, setAmount, type Removed } from './meal'

type Known = Pick<Journal, 'foods' | 'itemKcal'>

export interface Change {
  rows: MealItem[]
  /** A row to read for calories */
  read?: MealItem
  /** A plan line now crossed out, whose number is needed. later: his version is read first */
  line?: { text: string; later: boolean }
  /** Reads that no longer matter (the row changed, or got his own number) */
  cancel?: string[]
  /** His own number, to remember with the words */
  learn?: MealItem
  /** A row he removed, for Undo */
  gone?: Removed
}

/** A row for his words: his own number, a remembered one, or read */
export function rowFor(j: Known, typed: string, keep: Partial<MealItem> = {}): MealItem {
  const own = ownKcal(typed)
  if (own) return { id: newId(), ...keep, text: own.words, kcal: own.kcal, own: true }
  const words = typed.trim()
  const k = lookup(j, words)
  if (!k) return { id: newId(), ...keep, text: words, pending: { id: newId(), since: Date.now() } }
  return {
    id: newId(), ...keep, text: words, kcal: k.kcal,
    ...(k.own ? { own: true as const } : {}), ...(k.unit !== undefined ? { unit: k.unit } : {}),
    ...(k.parts ? { parts: k.parts } : {}), ...(k.cat ? { cat: k.cat } : {}),
  }
}

/** Adds food he typed */
export function addFood(j: Known, rows: MealItem[], typed: string): Change {
  const row = rowFor(j, typed)
  return { rows: [...rows, row], ...(row.pending ? { read: row } : {}), ...(row.own ? { learn: row } : {}) }
}

/** The same thing, only another count: "3 whole eggs" and "2 whole eggs" */
function newCount(from: string, to: string): number | null {
  const a = countOf(from), b = countOf(to)
  return a && b && a.rest.toLowerCase() === b.rest.toLowerCase() && a.n !== b.n ? b.n : null
}

const reads = (rows: MealItem[]) => rows.flatMap(r => (r.pending ? [r.pending.id] : []))

/** He changed a row's words (the tick, or a tap away) */
export function changeWords(j: Known, rows: MealItem[], id: string, typed: string, now = Date.now()): Change {
  const r = rows.find(x => x.id === id)
  if (!r) return { rows }
  const own = ownKcal(typed)
  const words = own ? own.words : typed.trim()

  // A plan line, or his version of one
  if (r.plan || r.for) {
    const lineId = r.plan ? r.id : r.for!
    const line = rows.find(x => x.id === lineId)
    if (!line) return { rows }
    const versions = rows.filter(x => x.for === lineId)
    // No words: the cross
    if (!words && !own) {
      if (r.plan) return { rows: rows.map(x => (x.id === lineId ? { ...x, struck: now } : x)), line: { text: line.text, later: false } }
      const out = removeRow(rows, r.id)
      return { rows: out.rows, ...(out.gone ? { gone: out.gone } : {}), cancel: reads([r]) }
    }
    // Unchanged: nothing to do
    if (!own && words === r.text.trim()) return { rows }
    const base = putBack(rows, lineId)
    const cancel = reads(versions)
    // Back to the plan's own words: the line as it was
    if (!own && words === line.text.trim()) return { rows: base, cancel }
    // Only the count changed: the line's number, scaled, no read
    const n = !own ? newCount(line.text, words) : null
    if (n !== null) return { rows: setAmount(base, lineId, n, now), line: { text: line.text, later: false }, cancel }
    // His own words (or number) for the line: his version takes its place, and the line is struck
    const mine = rowFor(j, typed, { for: lineId })
    if (!mine.text) mine.text = line.text
    const out = base.flatMap(x => (x.id === lineId ? [{ ...bareRow(x), struck: now }, mine] : [x]))
    return {
      rows: out, cancel, line: { text: line.text, later: !!mine.pending },
      ...(mine.pending ? { read: mine } : {}), ...(mine.own ? { learn: mine } : {}),
    }
  }

  // His own row
  if (!words && !own) {
    const out = removeRow(rows, r.id)
    return { rows: out.rows, ...(out.gone ? { gone: out.gone } : {}), cancel: reads([r]) }
  }
  if (own) {
    const { pending: _p, unit: _u, ...rest } = r
    const next: MealItem = { ...rest, kcal: own.kcal, own: true }
    if (words && words !== r.text.trim()) { next.text = words; delete next.name; delete next.parts }
    return { rows: rows.map(x => (x.id === r.id ? next : x)), cancel: reads([r]), learn: next }
  }
  if (words === r.text.trim()) return { rows }
  // Only the count changed, and the number for one is known (or follows when it arrives)
  const n = newCount(r.text, words)
  if (n !== null) return { rows: setAmount(rows, r.id, n, now) }
  const next = rowFor(j, words, { id: r.id, ...(r.for ? { for: r.for } : {}) })
  return { rows: rows.map(x => (x.id === r.id ? next : x)), cancel: reads([r]), ...(next.pending ? { read: next } : {}) }
}
