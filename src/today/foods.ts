/*
  Every food he types, remembered with its number, so the same words get the same number
  at once, with no read. Kept in the journal (Journal.foods), so it syncs like the log.

  - Each number says where it came from: the reader (with the reader's version, so a later
    change to the reader can refresh it) or him. His own number is never replaced by the reader's.
  - Counted foods ("3 eggs") keep the number for one, so "2 eggs" or "1 egg" needs no read either.
  - How often he added a food to each meal orders the suggestions.
  No React and no network here.
*/
import type { FoodCat, Journal, KnownFood, MealItem } from './log'
import { countOf, foodKey, scaled } from './amount'
import { itemKey } from './meal'

/** What he gets at once for these words: the number, whether it's his own, and the breakdown */
export interface Known { kcal: number; own: boolean; unit?: number; parts?: { name: string; kcal: number }[]; cat?: FoodCat }

/** The number for these words, if he has had them before (or they're a plan line whose number is kept) */
export function lookup(j: Pick<Journal, 'foods' | 'itemKcal'>, words: string): Known | null {
  const f = j.foods?.[foodKey(words)]
  const c = countOf(words)
  if (f) {
    const own = f.from === 'him'
    if (c && f.one !== undefined) return { kcal: scaled(f.one, c.n), own, unit: f.one, ...(c.n === countOf(f.words)?.n && f.parts ? { parts: f.parts } : {}), ...(f.cat ? { cat: f.cat } : {}) }
    if (f.kcal !== undefined) return { kcal: f.kcal, own, ...(f.parts ? { parts: f.parts } : {}), ...(f.cat ? { cat: f.cat } : {}) }
  }
  const k = j.itemKcal?.[itemKey(words)]
  if (k?.kcal !== undefined) return { kcal: k.kcal, own: false, ...(c ? { unit: k.kcal / c.n } : {}) }
  return null
}

export interface Learn {
  /** Only asked about: remembered for next time, but not eaten, so it isn't suggested */
  asked?: boolean
  words: string
  kcal: number
  from: 'reader' | 'him'
  reader?: string
  parts?: { name: string; kcal: number }[]
  cat?: FoodCat
}

/** Remembers a number for his words. The reader never replaces a number he gave. */
export function remember(j: Journal, l: Learn): Journal {
  const words = l.words.trim()
  if (!words) return j
  const key = foodKey(words)
  const was = j.foods?.[key]
  if (was?.from === 'him' && l.from === 'reader') return j
  const c = countOf(words)
  const next: KnownFood = {
    ...was, words, kcal: Math.round(l.kcal), from: l.from,
    ...(c ? { one: l.kcal / c.n } : {}),
  }
  if (l.from === 'reader' && l.reader) next.reader = l.reader
  else delete next.reader
  if (l.parts && l.parts.length > 1) next.parts = l.parts
  else delete next.parts
  if (l.cat) next.cat = l.cat
  if (!c) delete next.one
  // Asked about for the first time: kept back from suggestions. Anything else he does with it lets it in.
  if (l.asked && !was) next.asked = true
  else if (!l.asked) delete next.asked
  return { ...j, foods: { ...j.foods, [key]: next } }
}

/** He added this food to a meal: counted, for suggestions */
export function used(j: Journal, words: string, meal: string, now = Date.now()): Journal {
  const key = foodKey(words)
  const was = j.foods?.[key]
  const next: KnownFood = { ...(was ?? { words: words.trim() }), uses: { ...was?.uses, [meal]: (was?.uses?.[meal] ?? 0) + 1 }, last: now }
  delete next.asked
  return { ...j, foods: { ...j.foods, [key]: next } }
}

/** Rows a food read or his own number can teach: his own added food with a number */
export const teaches = (r: MealItem) => !r.plan && r.kcal !== undefined && !!r.text.trim() && !r.ofLine

/** A row's lesson: its words and number, and where they came from */
export function lessonOf(r: MealItem, reader?: string): Learn | null {
  if (!teaches(r)) return null
  // A portion other than one: the number for one portion of these words
  const kcal = r.x && !countOf(r.text) ? (r.unit ?? r.kcal! / r.x) : r.kcal!
  return { words: r.text, kcal, from: r.own ? 'him' : 'reader', ...(r.own ? {} : reader ? { reader } : {}), ...(r.parts ? { parts: r.parts } : {}), ...(r.cat ? { cat: r.cat } : {}) }
}

/**
 * Foods for the suggestion line.
 * Nothing typed: up to three foods he has added to this meal most often. Typing: foods he has logged whose words match
 * (words that start with what he typed first, then the ones he uses most).
 * Only foods with a number, never one already on this meal's list, and never one he only asked about.
 * meal: a meal's id, or EXTRAS for the Extras sheet.
 */
export function suggest(j: Pick<Journal, 'foods'>, meal: string, typed: string, onList: string[]): KnownFood[] {
  const listed = new Set(onList.map(foodKey))
  const q = typed.trim().toLowerCase()
  const all = Object.entries(j.foods ?? {})
    .filter(([k, f]) => (f.kcal !== undefined || f.one !== undefined) && !f.asked && !listed.has(k))
    .map(([, f]) => f)
  if (!q) {
    return all.filter(f => (f.uses?.[meal] ?? 0) > 0)
      .sort((a, b) => (b.uses![meal] - a.uses![meal]) || ((b.last ?? 0) - (a.last ?? 0)))
      .slice(0, 3)
  }
  const total = (f: KnownFood) => Object.values(f.uses ?? {}).reduce((s, n) => s + n, 0)
  return all.filter(f => f.words.toLowerCase().includes(q))
    .sort((a, b) => Number(b.words.toLowerCase().startsWith(q)) - Number(a.words.toLowerCase().startsWith(q)) || total(b) - total(a) || (b.last ?? 0) - (a.last ?? 0))
    .slice(0, 12)
}
