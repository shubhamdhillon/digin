/*
  A bottom sheet over a dimmed screen, like iOS.
  Close it by dragging it down, tapping outside or pressing Escape; it slides away.
  While a sheet is open, edge swipes for back and forward are off.
  With a footer, only the body scrolls: the header and footer stay put.
  Given the visible area (lib/viewport.ts, while he types), the sheet sits on the keyboard and is only
  as tall as its content, up to the visible area; a long list scrolls inside it. The page behind can't scroll.
  The tap that opened it never taps inside it: clicks in its first moments are ignored (sheetRules.ts).
  Sheets can sit on top of each other (the calendar over the Finish date sheet): Escape and the back swipe close only
  the top one. A floating sheet is drawn at the app's root, so it covers the whole screen wherever it was opened from.
*/
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSwipeNav } from '../lib/swipeNav'
import type { Area } from '../lib/viewport'
import { strayClick, typingBox } from './sheetRules'

/** The open sheets, oldest first. Only the last one answers Escape and the back swipe. */
const open: object[] = []
const isTop = (me: object) => open[open.length - 1] === me

/** float: drawn at the app's root instead of where it was opened, for a sheet opened from inside another sheet or
    from a screen with no sheets of its own (setup) */
export function Sheet({ onClose, children, label, tall = false, header, footer, area, grab = true, float = false }: {
  onClose: () => void; children: ReactNode; label: string; tall?: boolean
  header?: ReactNode; footer?: ReactNode; area?: Area | null; grab?: boolean; float?: boolean
}) {
  const [me] = useState(() => ({}))
  useEffect(() => {
    open.push(me)
    return () => { open.splice(open.indexOf(me), 1) }
  }, [me])
  const ref = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const scrim = useRef<HTMLButtonElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  const leaving = useRef(false)
  const opened = useRef(performance.now())
  const layer = useRef<HTMLDivElement>(null)

  // The click from the tap that opened this sheet lands on whatever is under the finger: ignore it.
  // On the window, in the capture phase, so it's stopped before anything in the sheet (or listening on the document) sees it.
  useEffect(() => {
    const guard = (e: MouseEvent) => {
      if (strayClick(opened.current, performance.now(), !!layer.current?.contains(e.target as Node))) { e.preventDefault(); e.stopPropagation() }
    }
    window.addEventListener('click', guard, true)
    return () => window.removeEventListener('click', guard, true)
  }, [])
  useSwipeNav({ block: true, dismiss: () => { if (isTop(me)) dismiss.current() } })

  /** Slide away, then close. */
  const dismiss = useRef(() => {
    const el = ref.current
    if (leaving.current) return
    leaving.current = true
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) { close.current(); return }
    el.style.transition = 'transform 200ms cubic-bezier(0.4, 0, 1, 1)'
    el.style.transform = 'translateY(110%)'
    if (scrim.current) { scrim.current.style.transition = 'opacity 200ms'; scrim.current.style.opacity = '0' }
    window.setTimeout(() => close.current(), 190)
  })

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    // A field inside that focused itself (to bring up the keyboard) keeps the focus
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && isTop(me)) dismiss.current() }
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('keydown', key)
      // Hand focus back, unless the next sheet has already taken it (a text box that brought up the keyboard)
      const now = document.activeElement
      if (!now || now === document.body || ref.current?.contains(now) || !now.isConnected) prev?.focus?.({ preventScroll: true })
    }
  }, [me])

  // While he types, the page behind never scrolls: only the sheet's list and the text field do
  const typing = !!area
  useEffect(() => {
    if (!typing) return
    const root = document.documentElement
    const was = [root.style.overflow, document.body.style.overflow]
    root.style.overflow = 'hidden'; document.body.style.overflow = 'hidden'
    const hold = (e: TouchEvent) => { if (!(e.target as Element).closest?.('.sheet__body, textarea, .kit-hints')) e.preventDefault() }
    document.addEventListener('touchmove', hold, { passive: false })
    return () => {
      root.style.overflow = was[0]; document.body.style.overflow = was[1]
      document.removeEventListener('touchmove', hold)
    }
  }, [typing])

  // Drag down to close. Starts only from the top of the sheet's scroll, so long sheets still scroll.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let y0 = 0, x0 = 0, dy = 0, active = false, dragging = false, lastY = 0, lastT = 0, vel = 0
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || leaving.current || el.classList.contains('is-typing')) { active = false; return }
      // Dragging inside a text box selects text, it never closes the sheet
      // Nor does turning a setup wheel (the You page asks setup's questions in a sheet)
      if ((e.target as Element).closest?.('textarea, input, .wheel')) { active = false; return }
      active = (body.current ?? el).scrollTop <= 0
      dragging = false
      y0 = lastY = e.touches[0].clientY; x0 = e.touches[0].clientX; lastT = performance.now(); dy = 0; vel = 0
    }
    const onMove = (e: TouchEvent) => {
      if (!active) return
      const t = e.touches[0]
      const d = t.clientY - y0, dx = t.clientX - x0
      if (!dragging) {
        if (d > 6 && d > Math.abs(dx)) { dragging = true; el.style.transition = 'none' }
        else if (d < -4 || Math.abs(dx) > 10) { active = false; return }
        else return
      }
      e.preventDefault()
      const now = performance.now()
      vel = (t.clientY - lastY) / Math.max(1, now - lastT)
      lastY = t.clientY; lastT = now
      dy = Math.max(0, d)
      el.style.transform = `translateY(${dy}px)`
      if (scrim.current) scrim.current.style.opacity = String(Math.max(0.15, 1 - dy / el.offsetHeight))
    }
    const onEnd = () => {
      if (!active || !dragging) { active = false; return }
      active = dragging = false
      if (dy > el.offsetHeight * 0.25 || (vel > 0.5 && dy > 30)) dismiss.current()
      else {
        el.style.transition = 'transform 240ms cubic-bezier(0.2, 0.8, 0.2, 1)'
        el.style.transform = ''
        if (scrim.current) { scrim.current.style.transition = 'opacity 240ms'; scrim.current.style.opacity = '' }
      }
    }
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onEnd)
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
    }
  }, [])

  const sheet = (
    <div className={`sheet-layer${float ? ' sheet-layer--float' : ''}`} ref={layer}>
      <button className="sheet-scrim" aria-label="Close" tabIndex={-1} ref={scrim} onClick={() => dismiss.current()} />
      <div className={`sheet ${tall ? 'sheet--tall' : ''} ${footer ? 'sheet--fixed' : ''} ${area ? 'is-typing' : ''}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={ref}
        style={area ? { position: 'fixed', top: 'auto', height: 'auto', ...typingBox(area), transition: 'none' } : undefined}>
        {grab && <div className="sheet__grab" aria-hidden="true" />}
        {header}
        {footer ? <>
          <div className="sheet__body" ref={body}>{children}</div>
          <div className="sheet__foot">{footer}</div>
        </> : children}
      </div>
    </div>
  )
  // The app's root, inside the phone frame on a laptop
  const root = float && typeof document !== 'undefined' ? document.querySelector('.app') : null
  return root ? createPortal(sheet, root) : sheet
}

export function SheetHead({ icon, title, line }: { icon?: ReactNode; title: string; line?: string }) {
  return (
    <div className="sheet__head">
      {icon && <div className="sheet__icon">{icon}</div>}
      <h2 className="sheet__title">{title}</h2>
      {line && <p className="sheet__line">{line}</p>}
    </div>
  )
}
