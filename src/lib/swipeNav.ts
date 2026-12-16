/*
  Swipe navigation, like a native app.
  - Swipe in from the left edge goes back wherever a Back button is showing.
  - Swipe in from the right edge goes forward again, where there is a "forward"
    (setup screens you've already answered).
  - An open sheet blocks both, the way iOS does.
  Screens register what back and forward mean; the newest registration wins.
  Taps on Back and Continue play the same slide, so gestures and buttons match.
*/
import { useEffect, useRef } from 'react'

export interface Nav { back?: () => void; forward?: () => void; block?: boolean; dismiss?: () => void }

const stack: { id: number; nav: { current: Nav } }[] = []
let seq = 0

export function currentNav(): { back?: () => void; forward?: () => void } | null {
  let back: (() => void) | undefined, forward: (() => void) | undefined
  for (let i = stack.length - 1; i >= 0; i--) {
    const n = stack[i].nav.current
    if (n.block) return null
    back ??= n.back
    forward ??= n.forward
  }
  return { back, forward }
}

/** Register what swiping means while this component is on screen. */
export function useSwipeNav(nav: Nav) {
  const ref = useRef(nav)
  ref.current = nav
  useEffect(() => {
    const entry = { id: ++seq, nav: ref }
    stack.push(entry)
    return () => { const i = stack.indexOf(entry); if (i >= 0) stack.splice(i, 1) }
  }, [])
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const screenEl = () => document.querySelector<HTMLElement>('.app > main, .app > form')

/** The new screen slides in: from the left after going back, from the right after going forward.
    `clear` resets a screen the swipe had dragged, in the same frame the new slide starts. */
export function playEnter(dir: 'back' | 'forward', clear?: HTMLElement) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (clear) { clear.style.transition = ''; clear.style.transform = ''; clear.style.boxShadow = ''; clear.style.willChange = '' }
    const el = screenEl()
    if (!el || reduced()) return
    el.animate(
      [{ transform: `translateX(${dir === 'back' ? '-28%' : '28%'})`, opacity: 0.4 }, { transform: 'translateX(0)', opacity: 1 }],
      { duration: 280, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    )
  }))
}

/** Go back or forward with the matching slide. Used by buttons and by the swipe. */
export function navigate(dir: 'back' | 'forward', run: () => void) {
  run()
  playEnter(dir)
}

/** Android's back gesture and button: close the top sheet, else go back a screen.
    With nothing left to go back to, the app closes as usual. */
export function startHardwareBack(): () => void {
  if (!/Android/i.test(navigator.userAgent)) return () => {}
  const trap = () => history.pushState({ diginBack: true }, '')
  trap()
  const onPop = () => {
    for (let i = stack.length - 1; i >= 0; i--) {
      const n = stack[i].nav.current
      if (n.block) { n.dismiss?.(); trap(); return }
      if (n.back) { navigate('back', n.back); trap(); return }
    }
    history.back()
  }
  window.addEventListener('popstate', onPop)
  return () => window.removeEventListener('popstate', onPop)
}

const EDGE = 28

/** Listens for edge swipes inside the app. Mounted once, in App. */
export function startEdgeSwipes(root: HTMLElement): () => void {
  let dir: 'back' | 'forward' | null = null
  let x0 = 0, y0 = 0, locked = false, dx = 0, lastX = 0, lastT = 0, vel = 0
  let el: HTMLElement | null = null
  let width = 0

  const reset = () => { dir = null; locked = false; dx = 0; el = null }

  const onStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) return reset()
    const nav = currentNav()
    if (!nav) return reset()
    const r = root.getBoundingClientRect()
    const t = e.touches[0]
    const fromLeft = t.clientX - r.left, fromRight = r.right - t.clientX
    if (fromLeft <= EDGE && nav.back) dir = 'back'
    else if (fromRight <= EDGE && nav.forward) dir = 'forward'
    else return reset()
    x0 = lastX = t.clientX; y0 = t.clientY; lastT = performance.now(); vel = 0
    width = r.width
    locked = false
  }

  const onMove = (e: TouchEvent) => {
    if (!dir) return
    const t = e.touches[0]
    const ddx = t.clientX - x0, ddy = t.clientY - y0
    if (!locked) {
      if (Math.abs(ddy) > 10 && Math.abs(ddy) > Math.abs(ddx)) return reset()
      if (Math.abs(ddx) < 8) return
      if ((dir === 'back' && ddx < 0) || (dir === 'forward' && ddx > 0)) return reset()
      locked = true
      el = screenEl()
      if (el) { el.style.transition = 'none'; el.style.willChange = 'transform'; el.style.boxShadow = '0 0 40px rgba(0,0,0,0.6)' }
    }
    e.preventDefault()
    const now = performance.now()
    vel = (t.clientX - lastX) / Math.max(1, now - lastT)
    lastX = t.clientX; lastT = now
    dx = dir === 'back' ? Math.max(0, ddx) : Math.min(0, ddx)
    if (el) el.style.transform = `translateX(${dx}px)`
  }

  const finish = (commit: boolean) => {
    const target = el, d = dir
    const nav = currentNav()
    if (!target || !d) return reset()
    const end = d === 'back' ? width : -width
    target.style.transition = 'transform 200ms cubic-bezier(0.3, 0.7, 0.4, 1)'
    target.style.transform = commit ? `translateX(${end}px)` : 'translateX(0)'
    const done = () => {
      target.style.transition = ''; target.style.transform = ''; target.style.boxShadow = ''; target.style.willChange = ''
    }
    if (commit && nav) {
      window.setTimeout(() => {
        const run = d === 'back' ? nav.back : nav.forward
        if (!run) return done()
        run()
        playEnter(d, target)
      }, 190)
    } else {
      window.setTimeout(done, 210)
    }
    reset()
  }

  const onEnd = () => {
    if (!dir || !locked) return reset()
    const far = Math.abs(dx) > width * 0.33
    const fast = dir === 'back' ? vel > 0.45 && dx > 40 : vel < -0.45 && dx < -40
    finish(far || fast)
  }
  const onCancel = () => { if (dir && locked) finish(false); else reset() }

  root.addEventListener('touchstart', onStart, { passive: true })
  root.addEventListener('touchmove', onMove, { passive: false })
  root.addEventListener('touchend', onEnd)
  root.addEventListener('touchcancel', onCancel)
  return () => {
    root.removeEventListener('touchstart', onStart)
    root.removeEventListener('touchmove', onMove)
    root.removeEventListener('touchend', onEnd)
    root.removeEventListener('touchcancel', onCancel)
  }
}
