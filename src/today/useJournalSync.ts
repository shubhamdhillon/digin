/*
  When the log is sent to the account: shortly after each change, when Home
  opens, when the app comes back to the front or back online, and every
  minute while it's open (to pick up other devices). Taps never wait for it.
*/
import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'
import { syncJournal } from '../lib/journalSync'
import { mergeJournal, sameJournal } from './merge'
import type { Journal } from './log'

const AFTER_CHANGE = 1500
const EVERY = 60_000

/** kick(): call it after saving a change. flush(): sync now and say whether the account confirmed it (signing out).
    adopt() takes in what other devices added. synced() is told what the account has, each time it confirms a sync
    (the sign-out check counts what came after). */
export function useJournalSync(jRef: MutableRefObject<Journal>, adopt: (j: Journal) => void, synced?: (account: Journal) => void): {
  kick: () => void; flush: () => Promise<boolean>
} {
  const told = useRef(synced)
  told.current = synced
  const busy = useRef(false)
  const again = useRef(false)
  const timer = useRef<number | undefined>(undefined)

  const run = useCallback(async () => {
    if (busy.current) { again.current = true; return }
    busy.current = true
    try {
      const sent = jRef.current
      const merged = await syncJournal(sent).catch(() => null)
      if (merged) {
        told.current?.(merged)
        // Taps made while it was sending are kept, and sent next time round
        const changed = jRef.current !== sent
        const next = changed ? mergeJournal(jRef.current, merged) : merged
        if (changed) again.current = true
        if (!sameJournal(next, jRef.current)) adopt(next)
      }
    } finally {
      busy.current = false
    }
    if (again.current) { again.current = false; window.clearTimeout(timer.current); timer.current = window.setTimeout(run, AFTER_CHANGE) }
  }, [jRef, adopt])

  const kick = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(run, AFTER_CHANGE)
  }, [run])

  const flush = useCallback(async (): Promise<boolean> => {
    window.clearTimeout(timer.current)
    const sent = jRef.current
    const merged = await syncJournal(sent).catch(() => null)
    if (!merged) return false
    told.current?.(merged)
    const next = jRef.current !== sent ? mergeJournal(jRef.current, merged) : merged
    if (!sameJournal(next, jRef.current)) adopt(next)
    return true
  }, [jRef, adopt])

  useEffect(() => {
    void run()
    const visible = () => document.visibilityState === 'visible'
    const id = window.setInterval(() => { if (visible()) void run() }, EVERY)
    const vis = () => { if (visible()) void run() }
    const online = () => void run()
    document.addEventListener('visibilitychange', vis)
    window.addEventListener('online', online)
    return () => {
      window.clearInterval(id)
      window.clearTimeout(timer.current)
      document.removeEventListener('visibilitychange', vis)
      window.removeEventListener('online', online)
    }
  }, [run])

  return { kick, flush }
}
