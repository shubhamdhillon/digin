/*
  Finishes food that was saved before its calories were known: the check was
  slow, the phone was offline, or the reader was busy. It tries again by the
  rule in retry.ts (5 seconds, 30 seconds, 2 minutes; offline waits for the internet).
  If those fail too, the item shows "Needs calories": he can retry or enter the number himself.
  Food it can't finish has no number: it counts as nothing until he gives one.
  Waiting food can be an extra, a row of a meal, an old "had something else" meal,
  or a plan line he crossed out (kept once in itemKcal, and on the meal's row, under the same id).
  A plan line is never his to fix: while its read has given up, the meal counts it as
  its share of the plan (meal.ts), and every time the app opens its read starts over, quietly.

  Every number that comes in for his own food is remembered with its words (foods.ts), so the
  same words later need no read.

  Read-ahead: plan lines with no kept number are read in the background, one at a time, a few
  seconds apart and only while nothing else is being read, so crossing one out later is instant.
  These reads live only here, not in the journal. One failure, a refusal or being offline stops
  read-ahead until the app next opens.
  The open meal's lines (first) go to the front: one after another with no gap, even after read-ahead
  has stopped (but not offline), each tried once per opening. A failure is left: the line's share covers it.

  A crossed-out line's number that comes in more than 8 seconds after his change is kept for next time,
  but that meal keeps the share it settled on (lineAnswer in meal.ts).
*/
import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'
import { dropVoice, hasInflight, loadVoice, readFood, READER_VERSION, takeInflight, type FoodRead } from '../lib/readFood'
import { afterFailure, answer, kindOf, RETRY_WAITS } from './retry'
import type { DayLog, Extra, FoodNote, ItemKcal, Journal, MealItem, MealLog } from './log'
import { deviceId } from './merge'
import { itemKey, lineAnswer, rowsFromRead } from './meal'
import { lessonOf, remember } from './foods'
import { extraRow } from './extras'

/** The gap between read-ahead reads, and after any other read */
export const AHEAD_GAP = 4000

type Note = FoodNote & { kcal?: number }
interface Waiting { id: string; text?: string; voice: boolean; since: number; tries: number; after?: number; plan?: boolean }

function waiting(j: Journal): Waiting[] {
  const out: Waiting[] = []
  const seen = new Set<string>()
  const add = (n: Note, plan?: boolean) => {
    if (n.pending && seen.has(n.pending.id)) return   // a crossed-out plan line and its kept number share one read
    if (n.pending) seen.add(n.pending.id)
    // A recording saved on another device isn't here to read: that device finishes it
    const elsewhere = n.pending?.voice && n.pending.by && n.pending.by !== deviceId()
    if (n.pending && !n.pending.stuck && !elsewhere) out.push({ id: n.pending.id, text: n.text, voice: !!n.pending.voice, since: n.pending.since, tries: n.pending.tries ?? 0, ...(n.pending.after ? { after: n.pending.after } : {}), ...(plan ? { plan } : {}) })
  }
  // Plan lines first: a crossed-out line's row shares its read, and needs no toast
  for (const [key, k] of Object.entries(j.itemKcal ?? {})) add({ ...k, text: key }, true)
  for (const d of Object.values(j.days)) {
    d.extras.forEach(x => add(x))
    Object.values(d.meals).forEach(m => { if (m.status === 'swap') add(m); m.rows?.forEach(r => add(r)) })
  }
  return out
}

/** A new journal with the one waiting food changed, or null when it's gone (removed or undone).
    A meal's row can become several rows (one line, several foods): rows() says how. */
export function patchPending(j: Journal, id: string, fn: <T extends Note>(n: T) => T, rows?: (r: MealItem) => MealItem[]): Journal | null {
  let hit = false
  const days: Record<string, DayLog> = {}
  for (const [key, d] of Object.entries(j.days)) {
    const extras = d.extras.map(x => (x.pending?.id === id ? (hit = true, fn<Extra>(x)) : x))
    const meals: Record<string, MealLog> = {}
    for (const [mid, m] of Object.entries(d.meals)) {
      let next = m.pending?.id === id ? (hit = true, fn<MealLog>(m)) : m
      if (next.rows?.some(r => r.pending?.id === id)) {
        hit = true
        next = { ...next, rows: next.rows.flatMap(r => (r.pending?.id === id ? (rows ? rows(r) : [fn<MealItem>(r)]) : [r])) }
      }
      meals[mid] = next
    }
    days[key] = { ...d, extras, meals }
  }
  let itemKcal = j.itemKcal
  for (const [key, k] of Object.entries(j.itemKcal ?? {})) {
    if (k.pending?.id !== id) continue
    hit = true
    itemKcal = { ...itemKcal, [key]: fn<ItemKcal>(k) }
  }
  return hit ? { ...j, days, ...(itemKcal ? { itemKcal } : {}) } : null
}

/** No number: it counts as nothing, and asks for one. */
const noKcal = <T extends Note>(n: T): T => { const next = { ...n }; delete next.kcal; return next }

/** Plan lines still to read ahead, in order: lines with no kept number (or read) yet, each once */
export function aheadList(j: Pick<Journal, 'itemKcal'>, lines: string[], tried: Set<string>): string[] {
  const seen = new Set<string>()
  return lines.filter(t => {
    const k = itemKey(t)
    if (!k || seen.has(k) || tried.has(k) || j.itemKcal?.[k]) return false
    seen.add(k)
    return true
  })
}

/** A number for a plan line, read ahead: kept, unless one arrived meanwhile. A read started for it since
    (he crossed it out) takes this answer too, along with every row waiting on it. */
export function keepAhead(j: Journal, text: string, kcal: number): Journal {
  const key = itemKey(text)
  const was = j.itemKcal?.[key]
  if (was?.kcal !== undefined) return j
  const value: ItemKcal = { kcal, from: 'reader', reader: READER_VERSION }
  if (was?.pending) {
    const done = patchPending(j, was.pending.id, n => { const k = { ...n, kcal }; delete k.pending; return k }, r => [lineAnswer(r, kcal)])
    if (done) return { ...done, itemKcal: { ...done.itemKcal, [key]: value } }
  }
  return { ...j, itemKcal: { ...j.itemKcal, [key]: value } }
}

export function useFoodQueue(jRef: MutableRefObject<Journal>, save: (next: Journal) => void, onRead: (r: FoodRead) => void, ahead: string[] = [], first: string[] = []): void {
  const slots = useRef(new Map<string, { tries: number; next: number; after: number; busy: boolean }>())
  // Read-ahead: what's been tried this session, the line being read, when the last read of any kind ended, and whether it has stopped
  const aheadState = useRef({ tried: new Set<string>(), busy: '' as string, lastEnd: 0, off: false })
  const aheadRef = useRef(ahead)
  aheadRef.current = ahead
  // The open meal's lines: tried once per opening (a new list is a new opening)
  const firstRef = useRef({ lines: first, tried: new Set<string>() })
  if (firstRef.current.lines !== first) firstRef.current = { lines: first, tried: new Set() }
  const apply = useCallback((id: string, fn: <T extends Note>(n: T) => T, rows?: (r: MealItem) => MealItem[]) => {
    const next = patchPending(jRef.current, id, fn, rows)
    if (next) save(next)
    return !!next
  }, [jRef, save])
  /** failed: the reader kept failing (Retry is offered); otherwise it couldn't make out the food (say it again) */
  const stuck = useCallback((id: string, failed: boolean, tries?: number) =>
    apply(id, n => ({ ...noKcal(n), pending: { ...n.pending!, stuck: true, ...(failed ? { failed: true } : {}), ...(tries ? { tries } : {}) } })), [apply])

  const run = useCallback(() => {
    for (const w of waiting(jRef.current)) {
      // A failed try already counted (by the sheet, or before a reload) waits its turn; a read asked to wait (after) too
      const slot = slots.current.get(w.id) ?? {
        tries: w.tries, after: w.after ?? 0, busy: false,
        next: Math.max(w.after ?? 0, w.tries ? Date.now() + RETRY_WAITS[Math.min(w.tries, RETRY_WAITS.length) - 1] : 0),
      }
      slots.current.set(w.id, slot)
      // A try the sheet already started (he logged while it was reading) is taken straight away
      if (slot.busy || (Date.now() < slot.next && !hasInflight(w.id))) continue
      slot.busy = true
      // A plan line being read ahead right now: its answer will land here too
      if (w.plan && aheadState.current.busy === itemKey(w.text ?? '')) { slot.busy = false; continue }
      slot.busy = true
      const job: Promise<FoodRead> = (takeInflight(w.id)
        ?? (w.voice
          ? loadVoice(w.id).then(a => { if (!a) throw new Error('gone'); return readFood({ audio: a }) })
          : w.text?.trim() ? readFood({ text: w.text.trim() }) : Promise.reject(new Error('gone'))))
        .then(answer)   // an "ok" answer with no foods is a failed try, and tried again
      job.then(r => {
        const learnt: MealItem[] = []
        const next = patchPending(jRef.current, w.id, n => {
          // A plan line's kept number: just the number, and which reader made it
          if (!('text' in n) && !('cat' in n)) { const k = { ...n, kcal: rowsFromRead({ id: '', text: '', plan: true }, r)[0].kcal, from: 'reader' as const, reader: READER_VERSION }; delete k.pending; return k }
          const out = { ...n, cat: r.cat, kcal: r.kcal, name: r.name, text: r.heard ?? n.text, items: r.items.map(i => ({ name: i.name, kcal: i.kcal })) }
          delete out.pending
          // An extra's words are remembered too, like food added to a meal
          if (!('status' in out)) learnt.push(extraRow(out as unknown as Extra))
          return out
        }, row => { const rows = rowsFromRead(row, r, w.text); learnt.push(...rows); return rows })
        if (next) {
          // His food's words are remembered with the number, so they need no read next time
          const taught = learnt.reduce((j, row) => { const l = lessonOf(row, READER_VERSION); return l ? remember(j, l) : j }, next)
          save(taught)
          if (!w.plan) onRead(r)
        }
        if (w.voice) void dropVoice(w.id)
        slots.current.delete(w.id)
        aheadState.current.lastEnd = Date.now()
      }).catch((e: unknown) => {
        aheadState.current.lastEnd = Date.now()
        const step = afterFailure(kindOf(e), slot.tries, Date.now() - w.since)
        if (step.do === 'stop') {
          // Nothing left to read: he says it again. Out of tries: Retry. The recording is kept for Retry.
          stuck(w.id, step.failed, step.tries || undefined)
          if (!step.failed && w.voice) void dropVoice(w.id)
          slots.current.delete(w.id); return
        }
        // Offline isn't a real try: look again shortly (and at once when the phone is back)
        if (step.do === 'online') { slot.next = Date.now() + 3000; slot.busy = false; return }
        slot.tries = step.tries
        apply(w.id, n => ({ ...n, pending: { ...n.pending!, tries: slot.tries } }))   // counted, so a reload doesn't start over
        slot.next = Date.now() + step.wait
        slot.busy = false
      })
    }
    readAhead()
  }, [apply, jRef, stuck])   // eslint-disable-line react-hooks/exhaustive-deps -- readAhead reads refs only

  /** One plan line read ahead: the open meal's first, at once; otherwise only if nothing else is being
      read and the last read ended a few seconds ago */
  function readAhead() {
    const a = aheadState.current
    if (a.busy) return
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false
    const f = firstRef.current
    const urgent = offline ? undefined : aheadList(jRef.current, f.lines, f.tried)[0]
    let text = urgent
    if (!text) {
      if (a.off || Date.now() - a.lastEnd < AHEAD_GAP) return
      if ([...slots.current.values()].some(s => s.busy)) return
      if (offline) { a.off = true; return }
      text = aheadList(jRef.current, aheadRef.current, a.tried)[0]
      if (!text) return
    }
    const key = itemKey(text)
    if (urgent) f.tried.add(key)
    a.tried.add(key)
    a.busy = key
    const line = text
    readFood({ text: line.trim() }).then(answer).then(r => {
      save(keepAhead(jRef.current, line, rowsFromRead({ id: '', text: '', plan: true }, r)[0].kcal!))
    }, () => { if (!urgent) a.off = true })   // read-ahead stops for the session; the open meal's line is just left
      .finally(() => { a.busy = ''; a.lastEnd = Date.now(); if (urgent) readAhead() })
  }

  // Plan lines whose read gave up start over every time the app opens, with no limit, quietly
  useEffect(() => {
    let j = jRef.current
    for (const k of Object.values(j.itemKcal ?? {})) {
      if (!k.pending?.stuck) continue
      j = patchPending(j, k.pending.id, n => ({ ...n, pending: { id: n.pending!.id, since: Date.now() } })) ?? j
    }
    if (j !== jRef.current) save(j)
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps -- once, when the app opens

  // Runs on every change to the journal (cheap when nothing is waiting), on a timer, and when the phone is back
  const ids = waiting(jRef.current).map(w => w.id).join(',')
  const more = (aheadList(jRef.current, ahead, aheadState.current.tried).length > 0 && !aheadState.current.off)
    || aheadList(jRef.current, first, firstRef.current.tried).length > 0
  useEffect(() => {
    if (!ids && !more) return
    run()
    const t = window.setInterval(run, 3000)
    const wake = () => { for (const s of slots.current.values()) s.next = s.after; run() }
    const vis = () => { if (document.visibilityState === 'visible') wake() }
    window.addEventListener('online', wake)
    document.addEventListener('visibilitychange', vis)
    return () => { window.clearInterval(t); window.removeEventListener('online', wake); document.removeEventListener('visibilitychange', vis) }
  }, [ids, more, first, run])
}
