/* The behaviour behind the sheet kit (kit.tsx): online, the tap away from the typing bar, and Removed · Undo. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { RemovedRow } from './kit'

/** Whether the phone is online, kept up to date. */
export function useOnline(): boolean {
  const [on, setOn] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false)
  useEffect(() => {
    const up = () => setOn(true), down = () => setOn(false)
    window.addEventListener('online', up); window.addEventListener('offline', down)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down) }
  }, [])
  return on
}

/** While the typing bar is open, the first tap anywhere outside it (the list, the dimmed background)
    calls away() and nothing else: it never opens another row or closes the sheet. */
export function useTapAway(open: boolean, away: () => void) {
  const fn = useRef(away)
  fn.current = away
  useEffect(() => {
    if (!open) return
    const tap = (ev: Event) => {
      const t = ev.target as Element | null
      if (t?.closest?.('[data-bar]')) return
      ev.preventDefault(); ev.stopPropagation()
      fn.current()
    }
    document.addEventListener('click', tap, true)
    return () => document.removeEventListener('click', tap, true)
  }, [open])
}

/** Puts the keyboard away */
export const blur = () => { (document.activeElement as HTMLElement | null)?.blur?.() }

const UNDO_MS = 5000

/** A removed row, kept for Undo for 5 seconds. pos: where it was on screen (-1: at the end). */
export function useRemoved<T>(): [{ item: T; pos: number } | null, (g: { item: T; pos: number } | null) => void] {
  const [gone, setGone] = useState<{ item: T; pos: number } | null>(null)
  useEffect(() => {
    if (!gone) return
    const t = window.setTimeout(() => setGone(cur => (cur === gone ? null : cur)), UNDO_MS)
    return () => window.clearTimeout(t)
  }, [gone])
  return [gone, setGone]
}

/** Puts the Removed · Undo row into a list of rows, where the removed row was */
export function withRemoved(list: ReactNode[], gone: { pos: number } | null, key: string, onUndo: () => void): ReactNode[] {
  if (!gone) return list
  const out = [...list]
  out.splice(Math.max(0, Math.min(gone.pos < 0 ? out.length : gone.pos, out.length)), 0, <RemovedRow key={`gone-${key}`} onUndo={onUndo} />)
  return out
}

