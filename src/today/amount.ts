/*
  How much of a food he had, changed without the AI.

  - Words that start with a whole number of things ("3 whole eggs", "1 scoop whey", "2 katori dal")
    are a count: − 3 +, steps of 1, never below 1. The words change with it.
  - Anything else ("250-300 ml milk", "200 g paneer", "Dal tadka") takes a portion: half, 1, 1½ or 2.
    The words stay; the row's second line says "half portion", "1½ portions" or "2 portions".

  The number always comes from the number for one (a count) or for one portion, so changing the
  amount back and forth never piles up rounding. Whole calories, rounded half up.
  No React and no network here.
*/

/** Words that make a leading number a weight or a volume, not a count */
const MEASURE = /^(g|gm|gms|gram|grams|kg|kgs|mg|ml|l|ltr|ltrs|litre|litres|liter|liters|oz|lb|lbs|cl|dl|cal|kcal|%)\b/i

export interface Count { n: number; rest: string }

/** "3 whole eggs" → 3 and "whole eggs". A range, fraction, decimal or measure is not a count. */
export function countOf(text: string): Count | null {
  const m = /^(\d{1,3})(?![\d.,/\-–x×])\s+(.+)$/i.exec(text.trim())
  if (!m) return null
  const n = Number(m[1])
  const rest = m[2].trim()
  if (n < 1 || MEASURE.test(rest) || /^[-–\d]/.test(rest)) return null
  return { n, rest }
}

/** The same words with another count */
export function withCount(text: string, n: number): string {
  const c = countOf(text)
  return c ? `${n} ${c.rest}` : text
}

export const PORTIONS = [0.5, 1, 1.5, 2] as const
export type Portion = (typeof PORTIONS)[number]

/** The row's second line for a portion other than one */
export function portionNote(x: number | undefined): string | undefined {
  if (!x || x === 1) return undefined
  if (x === 0.5) return 'half portion'
  if (x === 1.5) return '1½ portions'
  return `${x} portions`
}
export const portionLabel = (x: number) => (x === 0.5 ? 'half' : x === 1.5 ? '1½' : String(x))

/** Whole calories, half up */
export const whole = (n: number) => Math.floor(n + 0.5)

/** The number for a different amount: per one (a count) times the count, or per portion times the portion */
export const scaled = (unit: number, x: number) => whole(unit * x)

/* ---------- His own number, typed with the words ---------- */

/** "protein bar 210 cal", "chai 90 kcal", "1 bar 210cal", "dal 150 calories": the words, and his number.
    Only a number right before cal, kcal or calories at the very end counts ("100 g paneer" is not one). */
export function ownKcal(text: string): { words: string; kcal: number } | null {
  const m = /^(.*?)[\s,·:-]*\b(\d{1,5})\s*(?:kcal|cals?|calories)\.?\s*$/i.exec(text.trim())
  if (!m) return null
  return { words: m[1].trim(), kcal: Number(m[2]) }
}

/* ---------- The same food, however he writes it ---------- */

/** A word without a simple plural: "eggs" → "egg", "tomatoes" → "tomato", "glass" stays */
const single = (w: string) => (w.length > 3 && /oes$/.test(w) ? w.slice(0, -2) : w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w)

/** The key a food is remembered under. Lower case, single spaces, simple plurals as singular.
    A count is left out ("# egg"), so "1 egg" and "3 eggs" are the same food. */
export function foodKey(text: string): string {
  const norm = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ').split(' ').map(single).join(' ')
  const c = countOf(text)
  return c ? `# ${norm(c.rest)}` : norm(text)
}
