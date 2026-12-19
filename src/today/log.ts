/*
  What he actually did, day by day. Saved on the phone first, so a tap
  is never lost without signal, then sent to his account (useJournalSync),
  so every device he signs in on shows the same log. How two devices'
  copies are combined is in merge.ts. A day runs from 4 am to 4 am, so a
  late dinner after midnight still belongs to the evening before.
*/
import { WEEKDAYS, type Weekday } from './plan'

export type MealStatus = 'done' | 'swap' | 'skip'
/** Food being read, or that the reader couldn't finish.
    by: the device that saved it. A recording only exists on that device, so only it can read one.
    tries: failed attempts so far (see useFoodQueue). stuck + failed: the reader kept failing, so it asks
    him to retry or enter the calories; stuck alone: the reader couldn't make out what he said. */
/** since: when it was sent (the sheet waits 1 s before showing a spinner, and says "Taking longer" after 8 s).
    after: don't start reading before this time (a plan line's read waits a few seconds behind his version's).
    ahead: a plan line read before he needs it (read-ahead): one at a time, and it stops quietly for the session on any failure. */
export interface Pending { id: string; since: number; voice?: boolean; stuck?: boolean; by?: string; tries?: number; failed?: boolean; after?: number; ahead?: true }
/** What he typed or said, and how it was read. Only on food the reader estimated. */
export interface FoodNote {
  name?: string; text?: string; items?: { name: string; kcal: number }[]
  /** Saved before the calories were worked out. The app finishes it by itself, then removes this. */
  pending?: Pending
}
/** One row of a meal: a line of the plan, or food he added. */
export interface MealItem {
  id: string              // planned: "p0", "p1"… (its place in the plan); added: a new id
  text: string            // the plan's line as written, or his words ('' for a voice note not read yet)
  name?: string           // added food: the reader's name for it (kept for the breakdown; the row shows his words)
  plan?: true             // came from the plan
  for?: string            // his version of a plan line: the id of the line it replaces (that line is struck)
  struck?: number         // planned only: when he crossed it out
  kcal?: number           // whole calories. Missing: not known yet, or needs calories
  own?: true              // he entered the number himself, so it isn't an estimate
  cat?: FoodCat
  pending?: Pending
  parts?: { name: string; kcal: number }[]   // the reader's breakdown when it found several foods: shown, never edited
  x?: number              // the amount he chose, as a factor of the words that were read (or of the plan line)
  unit?: number           // the number at x = 1, so changing the amount never compounds rounding
  ofLine?: true           // his version made with the amount control: its number is the plan line's, times x
  share?: true            // a crossed-out line whose number wasn't known in time: this meal keeps its share for good
  t?: number              // last change, so two devices merge row by row
}
/* t is when the entry was last changed (ms since 1970), id tells the same entry
   apart on two devices. Both are filled in when a change is saved (stampJournal).
   A meal logged since the meal sheet (Dec 2026) is 'done' with rows: a copy of every row, struck ones
   included, and the plan's calories at the time (planKcal), so the day never changes when the plan does.
   'swap' and the FoodNote fields are only read from older logs (see readMeal in meal.ts). */
export interface MealLog extends FoodNote {
  status: MealStatus; at: number; cat?: FoodCat; size?: Size; kcal?: number; t?: number
  planKcal?: number
  rows?: MealItem[]
  planOff?: true          // "Something else": none of the plan was eaten
  gone?: Record<string, number>   // rows removed, and when
}
export interface WorkoutLog { status: 'done' | 'skip' | 'excused' | 'planned'; at?: number; makeupFor?: string; t?: number }
/** kcal is missing while it's being read, or when it needs calories: it counts as nothing. */
/** Food on top of the plan. Shown and changed as rows in the Extras sheet (extras.ts), like food added to a meal.
    own: he gave the number himself. x, unit: an amount he changed, as on a meal's row.
    size: an old quick pick, from before extras were typed. */
export interface Extra extends FoodNote { cat: FoodCat; size?: Size; kcal?: number; own?: true; x?: number; unit?: number; at: number; id?: string; t?: number }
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
  /** The old water count (one container each), per device: [added, taken away]. water is their total.
      Not added to any more: water is in ml now (see water.ts). */
  waterBy?: Record<string, [number, number]>
  /** Water in ml, added since water went by size. waterMlBy holds it per device, [added, taken away]. */
  waterMl?: number
  waterMlBy?: Record<string, [number, number]>
  /** What one old count is worth on this day, in ml. Written once, never changed. */
  waterSize?: number
}

/** Where a remembered number came from: the reader (tagged with the reader that made it, so a later
    change to the reader can refresh it), or him. His own numbers are never replaced. */
export type KcalFrom = 'reader' | 'him'

/** The calories of one plan line: read ahead of time (or when he first crosses it out), then kept for good. */
export interface ItemKcal { kcal?: number; pending?: Pending; from?: KcalFrom; reader?: string; t?: number }

/** A food he has typed before, by its words (see foodKey in amount.ts). The same words get the same number
    at once, with no read. Counted foods ("3 eggs") keep the number for one, so any count works. */
export interface KnownFood {
  words: string                // as he last wrote them
  kcal?: number                // for those words
  one?: number                 // for one, when the words count things
  from?: KcalFrom
  reader?: string
  parts?: { name: string; kcal: number }[]
  cat?: FoodCat
  uses?: Record<string, number>   // times he added it, by meal (for suggestions)
  last?: number                // last added
  asked?: true                 // only asked about ("Can I eat this?"), never logged: not a suggestion until he logs it
  t?: number
}

export interface Journal {
  start: string                 // first scored day, yyyy-mm-dd
  joined: string                // the day he first opened Today
  days: Record<string, DayLog>
  /** Plan lines' calories, by the line's words (see itemKey in meal.ts) */
  itemKcal?: Record<string, ItemKcal>
  /** Every food he has typed, with its number (see foods.ts) */
  foods?: Record<string, KnownFood>
  /** His weight by date, one per date (see weight.ts) */
  weights?: Record<string, { kg: number; t?: number }>
  /** Tape checks, by which check: 'start', or the Monday it came due (see tape.ts) */
  checks?: Record<string, TapeCheck>
  /** Kept once for every tape check: which arm, and the two lifts (or that he doesn't lift) */
  tape?: TapeSettings
  /** When he last started over (ms). A copy from an earlier era is dropped whole when merged (merge.ts). Missing: 0. */
  era?: number
}

/** One measured part of a tape check. Lengths in cm, like answers.waist. */
export interface TapePart {
  readings: number[]   // the 2 or 3 typed, in cm
  value: number        // the one kept: the average of two, the middle of three
  day: string          // the app day it was taken
  late?: true          // the waist, saved at or after 12:00 (after food it reads bigger)
  t?: number
}
/** One lift's best set. kg missing for a bodyweight move. */
export interface LiftSet { name: string; kg?: number; reps: number }
export interface LiftsPart { sets: LiftSet[]; day: string; t?: number }
export interface TapeCheck { waist?: TapePart; arm?: TapePart; lifts?: LiftsPart }
export interface TapeSettings {
  arm?: { side: 'left' | 'right'; t?: number }
  lifts?: { names?: [string, string]; none?: true; t?: number }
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
  const j = freshJournal(now)
  saveJournal(who, j)
  return j
}

/** A new, empty log. Joining (or starting over) after noon makes today a practice day: scoring starts tomorrow. */
export function freshJournal(now = new Date(), era?: number): Journal {
  const today = todayKey(now)
  const start = minutesNow(now) >= 12 * 60 ? addDays(today, 1) : today
  const j: Journal = { start, joined: today, days: {} }
  if (era) j.era = era
  return j
}

/** Signing out: this person's log leaves the phone (the account keeps it) */
/** The log on this phone, without making one when there's none */
export function peekJournal(who: string): Journal | null {
  try {
    const raw = localStorage.getItem(KEY(who))
    const j = raw ? JSON.parse(raw) as Journal : null
    return j && j.start && j.days ? j : null
  } catch { return null }
}

export function forgetJournal(who: string): void {
  try { localStorage.removeItem(KEY(who)) } catch { /* ignore */ }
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
