/*
  Finishes food that was saved before its calories were known: the check was
  slow, the phone was offline, or the reader was busy. It tries again by itself,
  right away, when the phone comes back online, when the app comes back to the
  front, and on a slowing timer. He never has to do anything.
*/
import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'
import { dropVoice, loadVoice, readFood, ReadFoodError, takeInflight, type FoodRead } from '../lib/readFood'
import { UNKNOWN_KCAL } from './food'
import type { DayLog, Extra, FoodNote, Journal, MealLog } from './log'
import { deviceId } from './merge'

type Note = FoodNote & { kcal?: number }
interface Waiting { id: string; text?: string; voice: boolean; since: number; kcal: number }

const GAPS = [4_000, 10_000, 30_000, 60_000, 300_000]   // between tries, then every 5 minutes
const GIVE_UP = 36 * 3600_000                            // after this it asks him to fix it
const ROUGH_AFTER = 10 * 60_000                          // unread this long: count a normal plate meanwhile, so the day isn't flattered

function waiting(j: Journal): Waiting[] {
  const out: Waiting[] = []
  const add = (n: Note) => {
    // A recording saved on another device isn't here to read: that device finishes it
    const elsewhere = n.pending?.voice && n.pending.by && n.pending.by !== deviceId()
    if (n.pending && !n.pending.stuck && !elsewhere) out.push({ id: n.pending.id, text: n.text, voice: !!n.pending.voice, since: n.pending.since, kcal: n.kcal ?? 0 })
  }
  for (const d of Object.values(j.days)) {
    d.extras.forEach(add)
    Object.values(d.meals).forEach(m => { if (m.status === 'swap') add(m) })
  }
  return out
}

/** A new journal with the one waiting food changed, or null when it's gone (removed or undone). */
function patch(j: Journal, id: string, fn: <T extends Note>(n: T) => T): Journal | null {
  let hit = false
  const days: Record<string, DayLog> = {}
  for (const [key, d] of Object.entries(j.days)) {
    const extras = d.extras.map(x => (x.pending?.id === id ? (hit = true, fn<Extra>(x)) : x))
    const meals: Record<string, MealLog> = {}
    for (const [mid, m] of Object.entries(d.meals)) meals[mid] = m.pending?.id === id ? (hit = true, fn<MealLog>(m)) : m
    days[key] = { ...d, extras, meals }
  }
  return hit ? { ...j, days } : null
}

export function useFoodQueue(jRef: MutableRefObject<Journal>, save: (next: Journal) => void, onRead: (r: FoodRead) => void): void {
  const slots = useRef(new Map<string, { tries: number; next: number; busy: boolean }>())
  const apply = useCallback((id: string, fn: <T extends Note>(n: T) => T) => {
    const next = patch(jRef.current, id, fn)
    if (next) save(next)
    return !!next
  }, [jRef, save])
  const stuck = useCallback((id: string) => apply(id, n => ({ ...n, kcal: UNKNOWN_KCAL, pending: { ...n.pending!, stuck: true } })), [apply])

  const run = useCallback(() => {
    for (const w of waiting(jRef.current)) {
      const slot = slots.current.get(w.id) ?? { tries: 0, next: 0, busy: false }
      slots.current.set(w.id, slot)
      if (slot.busy || Date.now() < slot.next) continue
      slot.busy = true
      const job: Promise<FoodRead> = takeInflight(w.id)
        ?? (w.voice
          ? loadVoice(w.id).then(a => { if (!a) throw new Error('gone'); return readFood({ audio: a }) })
          : w.text?.trim() ? readFood({ text: w.text.trim() }) : Promise.reject(new Error('gone')))
      job.then(r => {
        if (r.notFood) {
          apply(w.id, n => ({ ...n, kcal: UNKNOWN_KCAL, text: n.text ?? r.heard, pending: { ...n.pending!, stuck: true } }))
        } else {
          const found = apply(w.id, n => {
            const next = { ...n, cat: r.cat, kcal: r.kcal, name: r.name, text: r.heard ?? n.text, items: r.items.map(i => ({ name: i.name, kcal: i.kcal })) }
            delete next.pending
            return next
          })
          if (found) onRead(r)
        }
        if (w.voice) void dropVoice(w.id)
        slots.current.delete(w.id)
      }).catch((e: unknown) => {
        slot.tries++
        const age = Date.now() - w.since
        const dead = (e instanceof Error && e.message === 'gone') || (e instanceof ReadFoodError && e.kind === 'too-long') || age > GIVE_UP
        if (dead) { stuck(w.id); if (w.voice) void dropVoice(w.id); slots.current.delete(w.id); return }
        if (age > ROUGH_AFTER && w.kcal === 0) apply(w.id, n => ({ ...n, kcal: UNKNOWN_KCAL }))
        slot.next = Date.now() + GAPS[Math.min(slot.tries - 1, GAPS.length - 1)]
        slot.busy = false
      })
    }
  }, [apply, jRef, stuck])

  // Runs on every change to the journal (cheap when nothing is waiting), on a timer, and when the phone is back
  const ids = waiting(jRef.current).map(w => w.id).join(',')
  useEffect(() => {
    if (!ids) return
    run()
    const t = window.setInterval(run, 3000)
    const wake = () => { for (const s of slots.current.values()) s.next = 0; run() }
    const vis = () => { if (document.visibilityState === 'visible') wake() }
    window.addEventListener('online', wake)
    document.addEventListener('visibilitychange', vis)
    return () => { window.clearInterval(t); window.removeEventListener('online', wake); document.removeEventListener('visibilitychange', vis) }
  }, [ids, run])
}
