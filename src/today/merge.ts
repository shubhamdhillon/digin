/*
  Keeping one log across every device signed in to the same account.

  Each saved change is stamped (stampJournal): entries get an id and the time
  they were last changed, removals are written down, and water is counted per
  device. Two copies are then combined day by day (mergeJournal):

  - Planned meals and the workout hold one answer each: the most recent change wins.
    Un-ticking is a change too. When both copies have the meal as eaten, its rows
    are combined one by one: the newest change to each row wins, removed rows stay removed.
  - Plan lines' kept calories, and weights by date: the newest wins.
  - Tape checks: per check and per part (waist, arm, lifts), the newest wins. Which arm and the two lifts: the newest wins.
  - Extra food and walks: everything from both devices is kept.
  - Water: each device's ml add up (and the old counts, per device, as before).
    A day's size for its old counts is written once; if two devices wrote different ones, the smaller wins.
  - Anything removed stays removed, unless it was changed again after the removal.
  - "Not now" answers are kept from both. The earliest start date wins.
  - Starting over gives the log a new era. Two copies from different eras are never mixed: the newer era's copy is
    kept whole and the older one dropped, so a device still holding the old log can't bring any of it back.
*/
import { emptyDay, type DayLog, type Journal, type KnownFood, type MealItem, type MealLog, type TapeCheck, type TapeSettings } from './log'

const TAPE_PARTS = ['waist', 'arm', 'lifts'] as const

type Times = Record<string, number>
type Counts = Record<string, [number, number]>
interface Stamped { id?: string; t?: number }

/* This device */
const DEVICE = 'digin.device'
export function newId(): string {
  // randomUUID only exists on https and localhost: a phone testing over the local network has neither
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto && (typeof window === 'undefined' || window.isSecureContext)) return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`
}
export function deviceId(): string {
  try {
    const known = localStorage.getItem(DEVICE)
    if (known) return known
    const id = newId()
    localStorage.setItem(DEVICE, id)
    return id
  } catch {
    return 'this-device'   // no storage at all: nothing is kept between visits anyway
  }
}

/* Comparing */
function stable(v: unknown): string {
  return JSON.stringify(v, (_, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : x)
}
/** Same contents, whenever each was last changed. */
function same(a: object, b: object): boolean {
  return stable({ ...a, t: undefined }) === stable({ ...b, t: undefined })
}
export function sameJournal(a: Journal, b: Journal): boolean {
  return stable(a) === stable(b)
}

/* Combining small maps */
function latest(a?: Times, b?: Times): Times {
  const out: Times = { ...a }
  for (const [k, t] of Object.entries(b ?? {})) out[k] = Math.max(out[k] ?? 0, t)
  return out
}
function counts(a?: Counts, b?: Counts): Counts {
  const out: Counts = { ...a }
  for (const [k, [add, rem]] of Object.entries(b ?? {})) {
    const [a0, r0] = out[k] ?? [0, 0]
    out[k] = [Math.max(a0, add), Math.max(r0, rem)]
  }
  return out
}
const total = (c: Counts) => Object.values(c).reduce((n, [add, rem]) => n + add - rem, 0)
const filled = <T extends object>(o: T): T | undefined => (Object.keys(o).length ? o : undefined)
/** A day's count after a change: what isn't on any device's count yet goes on this one's */
function onThisDevice(by: Counts, now: number): Counts {
  const diff = now - total(by)
  if (diff) {
    const [add, rem] = by[deviceId()] ?? [0, 0]
    by[deviceId()] = diff > 0 ? [add + diff, rem] : [add, rem - diff]
  }
  return by
}

/* Stamping one change */
function stampOne<T extends object & Stamped>(prev: T | undefined, next: T, now: number): T {
  return prev && same(prev, next) ? { ...next, t: prev.t ?? now } : { ...next, t: now }
}
function stampList<T extends object & Stamped>(prev: T[], next: T[], removed: Times, now: number): T[] {
  const before = new Map(prev.filter(x => x.id).map(x => [x.id!, x]))
  const out = next.map(x => (x.id ? stampOne(before.get(x.id), x, now) : { ...x, id: newId(), t: now }))
  const kept = new Set(out.map(x => x.id))
  for (const id of before.keys()) if (!kept.has(id)) removed[id] = now
  return out
}
/** Food waiting for its calories is marked with the device that saved it. */
function own<T extends { pending?: { by?: string } }>(x: T): T {
  return x.pending && !x.pending.by ? { ...x, pending: { ...x.pending, by: deviceId() } } : x
}

/** A meal's rows, each stamped, with the ones taken away written down. */
function stampRows(prev: MealLog | undefined, next: MealLog, now: number): MealLog {
  if (!next.rows) return next
  const gone = latest(prev?.gone, next.gone)
  const rows = stampList(prev?.rows ?? [], next.rows.map(own), gone, now)
  const out: MealLog = { ...next, rows }
  if (filled(gone)) out.gone = gone
  else delete out.gone
  return out
}

/** One day after a change, with the change written down so it can be merged. */
export function stampDay(prev: DayLog, next: DayLog, now = Date.now()): DayLog {
  const removed = latest(prev.removed, next.removed)

  const meals: DayLog['meals'] = {}
  for (const [id, m] of Object.entries(next.meals)) meals[id] = stampOne(prev.meals[id], stampRows(prev.meals[id], own(m), now), now)
  for (const id of Object.keys(prev.meals)) if (!(id in next.meals)) removed[`m:${id}`] = now

  if (prev.workout && !next.workout) removed.w = now

  // Callers just set water; the difference goes on this device's count
  const waterBy = onThisDevice(counts(prev.waterBy, next.waterBy), next.water)
  const waterMlBy = onThisDevice(counts(prev.waterMlBy, next.waterMlBy), next.waterMl ?? 0)
  const waterSize = prev.waterSize ?? next.waterSize

  const day: DayLog = {
    ...next,
    meals,
    extras: stampList(prev.extras, next.extras.map(own), removed, now),
    walks: stampList(prev.walks, next.walks, removed, now),
    removed: filled(removed),
    waterBy: filled(waterBy),
    waterMlBy: filled(waterMlBy),
    waterSize,
  }
  if (!day.waterMlBy) delete day.waterMlBy
  if (!waterSize) delete day.waterSize
  if (next.workout) day.workout = stampOne(prev.workout, next.workout, now)
  else delete day.workout
  return day
}

/** The journal after a change (an action, an undo, or calories coming in), stamped. */
export function stampJournal(prev: Journal, next: Journal, now = Date.now()): Journal {
  const days: Journal['days'] = {}
  for (const key of new Set([...Object.keys(prev.days), ...Object.keys(next.days)])) {
    const p = prev.days[key]
    const n = next.days[key]
    // Undo can take a whole day away: it becomes an empty day that remembers what was removed
    days[key] = p === n ? n : stampDay(p ?? emptyDay(), n ?? emptyDay(), now)
  }
  const out: Journal = { ...next, days }
  if (next.itemKcal && next.itemKcal !== prev.itemKcal) {
    out.itemKcal = Object.fromEntries(Object.entries(next.itemKcal).map(([k, v]) => [k, stampOne(prev.itemKcal?.[k], v, now)]))
  }
  if (next.weights && next.weights !== prev.weights) {
    out.weights = Object.fromEntries(Object.entries(next.weights).map(([k, v]) => [k, stampOne(prev.weights?.[k], v, now)]))
  }
  if (next.checks && next.checks !== prev.checks) {
    out.checks = Object.fromEntries(Object.entries(next.checks).map(([k, c]) => {
      const p = prev.checks?.[k]
      const parts: TapeCheck = {}
      for (const part of TAPE_PARTS) {
        const v = c[part]
        if (v) (parts as Record<string, object>)[part] = stampOne(p?.[part] as (typeof v) | undefined, v, now)
      }
      return [k, parts]
    }))
  }
  if (next.tape && next.tape !== prev.tape) {
    const t: TapeSettings = {}
    if (next.tape.arm) t.arm = stampOne(prev.tape?.arm, next.tape.arm, now)
    if (next.tape.lifts) t.lifts = stampOne(prev.tape?.lifts, next.tape.lifts, now)
    out.tape = t
  }
  if (next.foods && next.foods !== prev.foods) {
    out.foods = Object.fromEntries(Object.entries(next.foods).map(([k, v]) => [k, stampOne(prev.foods?.[k], v, now)]))
  }
  return out
}

/** One remembered food from two devices: his own number beats the reader's, whichever is newer;
    otherwise the newer wins. Times added per meal take the higher count of the two. */
export function mergeFood(a: KnownFood | undefined, b: KnownFood | undefined): KnownFood | undefined {
  if (!a || !b) return a ?? b
  const mineA = a.from === 'him', mineB = b.from === 'him'
  const win = mineA !== mineB ? (mineA ? a : b) : (b.t ?? 0) > (a.t ?? 0) ? b : a
  const uses: Record<string, number> = { ...a.uses }
  for (const [m, n] of Object.entries(b.uses ?? {})) uses[m] = Math.max(uses[m] ?? 0, n)
  const out: KnownFood = { ...win, last: Math.max(a.last ?? 0, b.last ?? 0) || undefined }
  if (Object.keys(uses).length) out.uses = uses
  if (!out.last) delete out.last
  // Logged on either device: no longer only asked about
  if (out.uses || !a.asked || !b.asked) delete out.asked
  return out
}

/* Merging two copies */
/** The newer of two answers, unless it was removed after that. Ties keep the first. */
function pick<T extends Stamped>(a: T | undefined, b: T | undefined, gone: number | undefined): T | undefined {
  const win = !a ? b : !b ? a : (b.t ?? 0) > (a.t ?? 0) ? b : a
  return win && (gone === undefined || (win.t ?? 0) > gone) ? win : undefined
}
function mergeList<T extends Stamped>(a: T[], b: T[], removed: Times): T[] {
  const key = (x: T) => x.id ?? stable(x)
  const fromB = new Map(b.map(x => [key(x), x]))
  const out: T[] = []
  const seen = new Set<string>()
  // This device's order first, then what only the other one has
  for (const x of [...a, ...b]) {
    const k = key(x)
    if (seen.has(k)) continue
    seen.add(k)
    const win = pick(a.find(y => key(y) === k), fromB.get(k), x.id ? removed[x.id] : undefined)
    if (win) out.push(win)
  }
  return out
}

/** The newer answer for a meal. Eaten on both: its rows are combined one by one. */
function mergeMeal(a: MealLog | undefined, b: MealLog | undefined, gone: number | undefined): MealLog | undefined {
  const win = pick(a, b, gone)
  if (!win || !a?.rows || !b?.rows || a.status === 'skip' || b.status === 'skip') return win
  // Rows from before the meal was last taken away (Undo) don't come back
  const after = (r: MealItem) => gone === undefined || (r.t ?? 0) > gone
  const goneRows = latest(a.gone, b.gone)
  const out: MealLog = { ...win, rows: mergeList(a.rows.filter(after), b.rows.filter(after), goneRows) }
  if (filled(goneRows)) out.gone = goneRows
  return out
}

export function mergeDay(a: DayLog, b: DayLog): DayLog {
  const removed = latest(a.removed, b.removed)
  const meals: DayLog['meals'] = {}
  for (const id of new Set([...Object.keys(a.meals), ...Object.keys(b.meals)])) {
    const m = mergeMeal(a.meals[id], b.meals[id], removed[`m:${id}`])
    if (m) meals[id] = m
  }
  const waterBy = counts(a.waterBy, b.waterBy)
  const waterMlBy = counts(a.waterMlBy, b.waterMlBy)
  const dismissed = [...new Set([...(a.dismissed ?? []), ...(b.dismissed ?? [])])]
  const day: DayLog = {
    meals,
    water: Math.max(0, total(waterBy)),
    extras: mergeList(a.extras, b.extras, removed),
    walks: mergeList(a.walks, b.walks, removed),
  }
  const workout = pick(a.workout, b.workout, removed.w)
  if (workout) day.workout = workout
  if (dismissed.length) day.dismissed = dismissed
  if (filled(removed)) day.removed = removed
  if (filled(waterBy)) day.waterBy = waterBy
  // Not clamped: taking away on a day of old counts leaves this below 0, and the day's total is still right
  if (filled(waterMlBy)) { day.waterMlBy = waterMlBy; day.waterMl = total(waterMlBy) }
  const size = a.waterSize && b.waterSize ? Math.min(a.waterSize, b.waterSize) : a.waterSize ?? b.waterSize
  if (size) day.waterSize = size
  return day
}

const isJournal = (j: unknown): j is Journal =>
  !!j && typeof j === 'object' && typeof (j as Journal).start === 'string' && !!(j as Journal).days

/** This device's copy combined with another (the account's). Never loses either side's entries. */
export function mergeJournal(mine: Journal, theirs: unknown): Journal {
  if (!isJournal(theirs)) return mine
  const eraA = mine.era ?? 0, eraB = theirs.era ?? 0
  if (eraA !== eraB) return eraA > eraB ? mine : theirs
  const days: Journal['days'] = {}
  for (const key of new Set([...Object.keys(mine.days), ...Object.keys(theirs.days)])) {
    const a = mine.days[key]
    const b = theirs.days[key]
    days[key] = a && b ? mergeDay(a, b) : (a ?? b)
  }
  const first = (x: string, y?: string) => (y && y < x ? y : x)
  const out: Journal = { start: first(mine.start, theirs.start), joined: first(mine.joined, theirs.joined), days }
  if (eraA) out.era = eraA
  const kept: NonNullable<Journal['itemKcal']> = {}
  for (const k of new Set([...Object.keys(mine.itemKcal ?? {}), ...Object.keys(theirs.itemKcal ?? {})])) {
    const v = pick(mine.itemKcal?.[k], theirs.itemKcal?.[k], undefined)
    if (v) kept[k] = v
  }
  if (filled(kept)) out.itemKcal = kept
  const foods: NonNullable<Journal['foods']> = {}
  for (const k of new Set([...Object.keys(mine.foods ?? {}), ...Object.keys(theirs.foods ?? {})])) {
    const v = mergeFood(mine.foods?.[k], theirs.foods?.[k])
    if (v) foods[k] = v
  }
  if (filled(foods)) out.foods = foods
  const weights: NonNullable<Journal['weights']> = {}
  for (const k of new Set([...Object.keys(mine.weights ?? {}), ...Object.keys(theirs.weights ?? {})])) {
    const v = pick(mine.weights?.[k], theirs.weights?.[k], undefined)
    if (v) weights[k] = v
  }
  if (filled(weights)) out.weights = weights
  const checks: NonNullable<Journal['checks']> = {}
  for (const k of new Set([...Object.keys(mine.checks ?? {}), ...Object.keys(theirs.checks ?? {})])) {
    const a = mine.checks?.[k] ?? {}, b = theirs.checks?.[k] ?? {}
    const c: TapeCheck = {}
    for (const part of TAPE_PARTS) {
      const v = pick<Stamped>(a[part], b[part], undefined)
      if (v) (c as Record<string, unknown>)[part] = v
    }
    if (filled(c)) checks[k] = c
  }
  if (filled(checks)) out.checks = checks
  const tape: TapeSettings = {}
  const arm = pick(mine.tape?.arm, theirs.tape?.arm, undefined)
  const lifts = pick(mine.tape?.lifts, theirs.tape?.lifts, undefined)
  if (arm) tape.arm = arm
  if (lifts) tape.lifts = lifts
  if (filled(tape)) out.tape = tape
  return out
}
