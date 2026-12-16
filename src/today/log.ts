/*
  What he actually did, day by day. Saved on the phone first, so a tap
  is never lost without signal, then sent to his account (useJournalSync),
  so every device he signs in on shows the same log. How two devices'
  copies are combined is in merge.ts. A day runs from 4 am to 4 am, so a
  late dinner after midnight still belongs to the evening before.
*/
import { WEEKDAYS, type Weekday } from './plan'

export type MealStatus = 'done' | 'swap' | 'skip'
/** What he typed or said, and how it was read. Only on food the reader estimated. */
export interface FoodNote {
  name?: string; text?: string; items?: { name: string; kcal: number }[]
  /** Saved before the calories were worked out. The app finishes it by itself, then removes this. */
  /** by: the device that saved it. A recording only exists on that device, so only it can read one. */
  /** tries: failed attempts so far (see useFoodQueue). stuck + failed: the reader kept failing, so it asks
      him to retry or enter the calories; stuck alone: the reader couldn't make out what he said. */
  pending?: { id: string; since: number; voice?: boolean; stuck?: boolean; by?: string; tries?: number; failed?: boolean }
}
/* t is when the entry was last changed (ms since 1970), id tells the same entry
   apart on two devices. Both are filled in when a change is saved (stampJournal). */
export interface MealLog extends FoodNote { status: MealStatus; at: number; cat?: FoodCat; size?: Size; kcal?: number; t?: number }
export interface WorkoutLog { status: 'done' | 'skip' | 'excused' | 'planned'; at?: number; makeupFor?: string; t?: number }
export interface Extra extends FoodNote { cat: FoodCat; size?: Size; kcal: number; at: number; id?: string; t?: number }
export interface Walk { min: number; at: number; id?: string; t?: number }

export interface DayLog {
  meals: Record<string, MealLog>
  workout?: WorkoutLog
  water: number
  extras: Extra[]
  walks: Walk[]
  dismissed?: string[]   // meals he said "Not now" to at night
  /** What was removed and when, so another device's copy doesn't bring it back.
   *  Keys: "m:<meal id>", "w" for the workout, or an extra's or walk's id. */
  removed?: Record<string, number>
  /** Glasses of water per device: [added, taken away]. water is their total. */
  waterBy?: Record<string, [number, number]>
}

export interface Journal {
  start: string                 // first scored day, yyyy-mm-dd
  joined: string                // the day he first opened Today
  days: Record<string, DayLog>
}

export type FoodCat = 'home' | 'fruit' | 'pizza' | 'burger' | 'fried' | 'sweets' | 'packaged' | 'drinks' | 'takeaway' | 'other'
export type Size = 0 | 1 | 2

export const emptyDay = (): DayLog => ({ meals: {}, water: 0, extras: [], walks: [] })

/* Dates */
const pad = (n: number) => String(n).padStart(2, '0')
export const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const dateOf = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d) }
export const addDays = (key: string, n: number) => { const d = dateOf(key); d.setDate(d.getDate() + n); return keyOf(d) }
export const daysBetween = (a: string, b: string) => Math.round((dateOf(b).getTime() - dateOf(a).getTime()) / 86400000)
export const weekdayOf = (key: string): Weekday => WEEKDAYS[(dateOf(key).getDay() + 6) % 7]
export const mondayOf = (key: string) => addDays(key, -WEEKDAYS.indexOf(weekdayOf(key)))

/** Which day it is for the app: the day changes at 4 am. */
export function todayKey(now = new Date()): string {
  const d = new Date(now.getTime() - 4 * 3600 * 1000)
  return keyOf(d)
}
/** Minutes since midnight of the app's day (so 1 am reads as 25 × 60). */
export function minutesNow(now = new Date()): number {
  const m = now.getHours() * 60 + now.getMinutes()
  return m < 4 * 60 ? m + 1440 : m
}

const KEY = (who: string) => `digin.journal.v2.${who || 'me'}`

/** Logs from before the account sync are dropped, not converted. */
function dropOldLogs() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k?.startsWith('digin.journal.v1.')) localStorage.removeItem(k)
    }
  } catch { /* ignore */ }
}

export function loadJournal(who: string, now = new Date()): Journal {
  dropOldLogs()
  try {
    const raw = localStorage.getItem(KEY(who))
    if (raw) {
      const j = JSON.parse(raw) as Journal
      if (j && j.start && j.days) return j
    }
  } catch { /* start fresh */ }
  // Joining after noon makes today a practice day. Scoring starts tomorrow.
  const today = todayKey(now)
  const start = minutesNow(now) >= 12 * 60 ? addDays(today, 1) : today
  const j: Journal = { start, joined: today, days: {} }
  saveJournal(who, j)
  return j
}

export function saveJournal(who: string, j: Journal): void {
  try { localStorage.setItem(KEY(who), JSON.stringify(j)) } catch { /* storage full or private mode */ }
}

export const dayLog = (j: Journal, key: string): DayLog => j.days[key] ?? emptyDay()

/** Returns a new journal with one day changed. Never edits in place. */
export function withDay(j: Journal, key: string, change: (d: DayLog) => DayLog): Journal {
  const before = dayLog(j, key)
  const copy: DayLog = { ...before, meals: { ...before.meals }, extras: [...before.extras], walks: [...before.walks] }
  return { ...j, days: { ...j.days, [key]: change(copy) } }
}
