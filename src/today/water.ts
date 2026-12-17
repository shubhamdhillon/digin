/*
  Water, in millilitres.

  A day keeps:
  - waterMl: ml added since water went by size. Callers set it; stamping puts each change on this phone's
    count (waterMlBy, in merge.ts), so two phones' adds and removes add up.
  - water: the old count of one container (and waterBy, per phone), from before. Never added to any more,
    but a phone still on the old version may, and it still merges.
  - waterSize: what one old count is worth on that day. Written once (fixSizes), from his usual size at the
    time, and never changed, so changing his usual never changes a past day.

  A day's water = waterMl + water × waterSize, never shown below 0.
*/
import { containerMl, type Container } from '../onboarding/answers'
import { fmtLitres } from '../onboarding/plan'
import type { DayLog, Journal } from './log'

export { fmtLitres }

/** The sizes in the Water sheet, in order */
export const SIZES: { c: Container; label: string }[] = [
  { c: 'glass', label: 'Glass · 250 ml' },
  { c: 'small', label: 'Bottle · 500 ml' },
  { c: 'sipper', label: 'Bottle · 750 ml' },
  { c: 'big', label: 'Bottle · 1 L' },
]
export const sizeLabel = (c: Container) => SIZES.find(s => s.c === c)!.label
export const usualMl = (c: Container | undefined) => containerMl[c ?? 'glass']
/** "glass" or "bottle", for the tour */
export const sizeWord = (c: Container | undefined) => ((c ?? 'glass') === 'glass' ? 'glass' : 'bottle')
/** "a glass, 250 ml", for screen readers */
export const sizeSpoken = (c: Container | undefined) => {
  const ml = usualMl(c)
  return `a ${sizeWord(c)}, ${ml >= 1000 ? `${fmtLitres(ml)} litre${ml === 1000 ? '' : 's'}` : `${ml} ml`}`
}

/** A day's water in ml. usual stands in for a day's old counts only until its size is written. */
export function waterOf(d: DayLog | undefined, usual: number): number {
  if (!d) return 0
  return Math.max(0, (d.waterMl ?? 0) + (d.water ?? 0) * (d.waterSize ?? usual))
}

/** "1.5 of 3 L" */
export const waterText = (ml: number, goal: number) => `${fmtLitres(ml)} of ${fmtLitres(goal)} L`
/** "750 ml", "1 L" */
export const mlText = (ml: number) => (ml >= 1000 ? `${fmtLitres(ml)} L` : `${ml} ml`)
/** The toast after an add. A chip that wasn't his usual becomes it, and the toast says so. */
export const addedText = (ml: number, after: number, goal: number, newUsual: boolean) =>
  newUsual ? `Added ${mlText(ml)}. A tap now adds ${mlText(ml)}.` : waterText(after, goal)

export const addWater = (d: DayLog, ml: number): DayLog => ({ ...d, waterMl: (d.waterMl ?? 0) + ml })

/** Takes ml away, never below 0 */
export function removeWater(d: DayLog, ml: number, usual: number): DayLog {
  const take = Math.min(ml, waterOf(d, usual))
  return take > 0 ? { ...d, waterMl: (d.waterMl ?? 0) - take } : d
}

/** Writes his usual size on every day that still has old counts and no size, so it never changes after.
    null when there's nothing to write. */
export function fixSizes(j: Journal, usual: number): Journal | null {
  let days: Journal['days'] | null = null
  for (const [key, d] of Object.entries(j.days)) {
    if (d.water && !d.waterSize) {
      days ??= { ...j.days }
      days[key] = { ...d, waterSize: usual }
    }
  }
  return days ? { ...j, days } : null
}

/* What this phone added, so "Remove last" takes away the right size. Kept on this phone only, for one day. */
const LAST = 'digin.water.last'
/** Signing out: which water add was his last leaves the phone */
export function forgetWaterLast() { try { localStorage.removeItem(LAST) } catch { /* ignore */ } }
type Store = Pick<Storage, 'getItem' | 'setItem'>
const local = (): Store | null => { try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null } }

function readAdds(key: string, store: Store | null): number[] {
  try {
    const raw = store?.getItem(LAST)
    const v = raw ? (JSON.parse(raw) as { key: string; adds: number[] }) : null
    return v && v.key === key && Array.isArray(v.adds) ? v.adds : []
  } catch { return [] }
}
function writeAdds(key: string, adds: number[], store: Store | null) {
  try { store?.setItem(LAST, JSON.stringify({ key, adds })) } catch { /* no storage: Remove last takes his usual */ }
}
/** Notes an add made on this phone. Another day's notes are dropped. */
export function noteAdd(key: string, ml: number, store = local()) {
  writeAdds(key, [...readAdds(key, store), ml].slice(-50), store)
}
/** What Remove last takes away: the most recent add on this phone that day, or one usual size when that isn't known */
export function takeLast(key: string, usual: number, store = local()): number {
  const adds = readAdds(key, store)
  const ml = adds.pop()
  writeAdds(key, adds, store)
  return ml ?? usual
}
/** Forgets the most recent add (its toast's Undo took it away) */
export function forgetLast(key: string, store = local()) {
  const adds = readAdds(key, store)
  adds.pop()
  writeAdds(key, adds, store)
}
