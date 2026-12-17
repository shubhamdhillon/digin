/*
  A meal he has started changing but not logged yet: crossed-out lines, food he
  added, and anything half-typed. Kept on this phone until the meal is logged or
  its day ends, so closing the sheet (or a swipe down) never loses what he typed.
  Opening the meal again shows it as he left it.

  A draft is not the log: nothing here is sent to the account. When he logs the
  meal, its rows go into the log through store(), and any food still being read
  is handed to the queue (useFoodQueue), which finishes it there.

  Food he adds to a draft is read here, so the number is ready whether the sheet
  is open or not, with the same retries as the queue (retry.ts). Offline it waits for the internet.
*/
import { useSyncExternalStore } from 'react'
import { handOff, loadVoice, dropVoice, readFood, type FoodInput, type FoodRead } from '../lib/readFood'
import { readWithRetries } from './retry'
import { addDays, dateOf, todayKey, type MealItem } from './log'
import { rowsFromRead } from './meal'

/** A row open for changing in the meal sheet's field: its words as he's typing them */
export interface Editing { id: string; text: string }

export interface Draft {
  rows?: MealItem[]      // missing on a logged meal: its rows are in the log
  planOff?: true         // "Something else"
  typing?: string        // the Add item row is open, with these words
  edit?: Editing
  t: number              // when it was last changed
}

type Drafts = Record<string, Draft>

const KEY = (who: string) => `digin.drafts.v1.${who || 'me'}`
const at = (day: string, meal: string) => `${day}|${meal}`

/** When an app day ends: 4 am the next morning. */
const dayEnd = (day: string) => { const d = dateOf(addDays(day, 1)); d.setHours(4); return d.getTime() }

/** A draft lasts until its day ends. One made while filling in yesterday lasts while yesterday can be filled in. */
function fresh(key: string, d: Draft, now: number): boolean {
  const day = key.split('|')[0]
  if (now < dayEnd(day)) return true
  return day === addDays(todayKey(new Date(now)), -1) && d.t >= dayEnd(day)
}

let who = ''
let all: Drafts = {}
let loaded = false
const listeners = new Set<() => void>()

function load(w: string) {
  if (w === who && loaded) return
  who = w
  loaded = true
  try { all = JSON.parse(localStorage.getItem(KEY(w)) ?? '{}') as Drafts } catch { all = {} }
  purge()
}

function purge() {
  const now = Date.now()
  const keep: Drafts = {}
  for (const [k, d] of Object.entries(all)) {
    if (fresh(k, d, now)) keep[k] = d
    else for (const r of d.rows ?? []) if (r.pending?.voice) void dropVoice(r.pending.id)
  }
  if (Object.keys(keep).length !== Object.keys(all).length) { all = keep; persist() }
}

/** Signing out: his unlogged drafts leave the phone */
export function forgetDrafts(w: string) {
  try { localStorage.removeItem(KEY(w)) } catch { /* ignore */ }
  if (w === who) { all = {}; loaded = false }
}

function persist() {
  try { localStorage.setItem(KEY(who), JSON.stringify(all)) } catch { /* storage full or private mode */ }
  for (const l of listeners) l()
}

export function getDraft(w: string, day: string, meal: string): Draft | undefined {
  load(w)
  return all[at(day, meal)]
}

/** Replaces a meal's draft. null (or nothing left in it) removes it. */
export function putDraft(w: string, day: string, meal: string, d: Draft | null) {
  load(w)
  const k = at(day, meal)
  const empty = !d || (!d.rows && !d.planOff && d.typing === undefined && !d.edit)
  if (empty) { if (!(k in all)) return; const next = { ...all }; delete next[k]; all = next }
  else all = { ...all, [k]: { ...d, t: Date.now() } }
  persist()
}

function subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn) } }

/** The draft for one meal, kept up to date as reads come back. */
export function useDraft(w: string, day: string, meal: string): Draft | undefined {
  load(w)
  return useSyncExternalStore(subscribe, () => all[at(day, meal)])
}

/* ---------- Reading food added to a draft ---------- */

interface Job { attempt?: Promise<FoodRead>; live: boolean; stop: boolean }
const running = new Map<string, Job>()

/** Changes one row of a draft, wherever it is now. Gone (logged, removed, changed again, his own number typed):
    nothing happens, and null comes back. Otherwise the row as it is now. */
function patchRow(w: string, pendingId: string, fn: (r: MealItem) => MealItem[]): MealItem[] | null {
  load(w)
  for (const [k, d] of Object.entries(all)) {
    const was = d.rows?.find(r => r.pending?.id === pendingId)
    if (!was) continue
    const now = fn(was)
    all = { ...all, [k]: { ...d, rows: d.rows!.flatMap(r => (r.pending?.id === pendingId ? now : [r])) } }
    persist()
    return now
  }
  return null
}

/** Told about every number a draft's read brings in, so the words are remembered (foods.ts, through store()) */
let learner: ((rows: MealItem[]) => void) | null = null
export const onLearn = (fn: ((rows: MealItem[]) => void) | null) => { learner = fn }

const sleep = (ms: number) => new Promise<void>(res => window.setTimeout(res, ms))
const online = () => new Promise<void>(res => {
  if (navigator.onLine) { window.setTimeout(res, 3000); return }   // said offline but isn't: look again shortly
  window.addEventListener('online', () => res(), { once: true })
})

/** Reads one added row, trying again by the same rule as the queue (retry.ts).
    The answer lands in the draft, even if the sheet has closed. */
export function readRow(w: string, row: MealItem, input?: FoodInput) {
  const p = row.pending
  if (!p || p.stuck || running.has(p.id)) return
  const job: Job = { live: false, stop: false }
  running.set(p.id, job)
  let first = input
  const read = () => {
    const i = first; first = undefined
    return (i ? Promise.resolve(i)
      : p.voice ? loadVoice(p.id).then(a => { if (!a) throw new Error('gone'); return { audio: a } as FoodInput })
      : row.text.trim() ? Promise.resolve({ text: row.text.trim() }) : Promise.reject(new Error('gone')))
      .then(x => readFood(x))
  }
  const asked = row.text.trim()
  void readWithRetries({
    read, sleep, online,
    onAttempt: a => { job.attempt = a; job.live = true; a.then(() => { job.live = false }, () => { job.live = false }) },
    onTry: tries => patchRow(w, p.id, x => [{ ...x, pending: { ...x.pending!, tries } }]),
    stopped: () => job.stop,
  }, p.tries ?? 0, p.since).then(out => {
    if ('handedOver' in out) return
    if ('ok' in out) {
      const now = patchRow(w, p.id, x => rowsFromRead(x, out.ok, asked))
      if (now) learner?.(now)
      if (p.voice) void dropVoice(p.id)
    } else {
      patchRow(w, p.id, x => [{ ...x, pending: { ...x.pending!, stuck: true, tries: out.tries, ...(out.failed ? { failed: true } : {}) } }])
    }
  }).finally(() => { if (running.get(p.id) === job) running.delete(p.id) })
}

/** Reads left unfinished when the app closed carry on when it opens. */
export function resumeReads(w: string) {
  load(w)
  for (const d of Object.values(all)) for (const r of d.rows ?? []) if (r.pending && !r.pending.stuck) readRow(w, r)
}

/** He typed his own number on a row still being read: the read stops, and its answer, if it comes, is ignored. */
export function cancelRead(pendingId: string) {
  const job = running.get(pendingId)
  if (!job) return
  job.stop = true
  running.delete(pendingId)
}

/** He logged: the queue takes over the reads still under way, starting with the try in progress. */
export function handOver(rows: MealItem[]) {
  for (const r of rows) {
    const job = r.pending && !r.pending.stuck ? running.get(r.pending.id) : undefined
    if (!job) continue
    job.stop = true
    // Only a try still under way: one that already failed has been counted, and the queue goes on from there
    if (job.attempt && job.live) handOff(r.pending!.id, job.attempt)
    running.delete(r.pending!.id)
  }
}
