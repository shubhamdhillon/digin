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
*/
import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'
import { dropVoice, hasInflight, loadVoice, readFood, takeInflight, usableRead, type FoodRead } from '../lib/readFood'
import { afterFailure, kindOf, RETRY_WAITS } from './retry'
import type { DayLog, Extra, FoodNote, ItemKcal, Journal, MealItem, MealLog } from './log'
import { deviceId } from './merge'
import { rowsFromRead } from './meal'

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

export function useFoodQueue(jRef: MutableRefObject<Journal>, save: (next: Journal) => void, onRead: (r: FoodRead) => void): void {
  const slots = useRef(new Map<string, { tries: number; next: number; after: number; busy: boolean }>())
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
      const job: Promise<FoodRead> = takeInflight(w.id)
        ?? (w.voice
          ? loadVoice(w.id).then(a => { if (!a) throw new Error('gone'); return readFood({ audio: a }) })
          : w.text?.trim() ? readFood({ text: w.text.trim() }) : Promise.reject(new Error('gone')))
      job.then(raw => {
        const r = usableRead(raw)
        if (!r) {
          apply(w.id, n => ({ ...noKcal(n), text: n.text || raw.heard, pending: { ...n.pending!, stuck: true } }))
        } else {
          const found = apply(w.id, n => {
            // A plan line's kept number: just the number
            if (!('text' in n) && !('cat' in n)) { const k = { ...n, kcal: rowsFromRead({ id: '', text: '', plan: true }, r)[0].kcal }; delete k.pending; return k }
            const next = { ...n, cat: r.cat, kcal: r.kcal, name: r.name, text: r.heard ?? n.text, items: r.items.map(i => ({ name: i.name, kcal: i.kcal })) }
            delete next.pending
            return next
          }, row => rowsFromRead(row, r))
          if (found && !w.plan) onRead(r)
        }
        if (w.voice) void dropVoice(w.id)
        slots.current.delete(w.id)
      }).catch((e: unknown) => {
        const step = afterFailure(kindOf(e), slot.tries, Date.now() - w.since)
        if (step.do === 'stop') {
          // Nothing left to read: he says it again. Out of tries: Retry. The recording is kept for Retry.
          stuck(w.id, step.failed, step.tries || undefined)
          if (!step.failed && w.voice) void dropVoice(w.id)
          slots.current.delete(w.id); return
        }
        // Offline isn't a real try: look again shortly (and at once when the phone is back)
        if (step.do === 'online') { slot.next = Date.now() + RETRY_WAITS[0]; slot.busy = false; return }
        slot.tries = step.tries
        apply(w.id, n => ({ ...n, pending: { ...n.pending!, tries: slot.tries } }))   // counted, so a reload doesn't start over
        slot.next = Date.now() + step.wait
        slot.busy = false
      })
    }
  }, [apply, jRef, stuck])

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
  useEffect(() => {
    if (!ids) return
    run()
    const t = window.setInterval(run, 3000)
    const wake = () => { for (const s of slots.current.values()) s.next = s.after; run() }
    const vis = () => { if (document.visibilityState === 'visible') wake() }
    window.addEventListener('online', wake)
    document.addEventListener('visibilitychange', vis)
    return () => { window.clearInterval(t); window.removeEventListener('online', wake); document.removeEventListener('visibilitychange', vis) }
  }, [ids, run])
}
