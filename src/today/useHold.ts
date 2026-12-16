/*
  Tap does the obvious thing, holding opens the options.
  Holding on iPhone would normally select text or open the system menu,
  so both are blocked on these tiles (see .hold in today.css).
  Keyboard: Enter or Space taps, the context-menu key or Shift+F10 holds.
*/
import { useRef } from 'react'

const HOLD_MS = 450
const MOVE_PX = 10

export function useHold(onTap: () => void, onHold: () => void) {
  const timer = useRef<number | undefined>(undefined)
  const start = useRef<{ x: number; y: number } | null>(null)
  const held = useRef(false)

  const clear = () => { window.clearTimeout(timer.current); timer.current = undefined }

  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return
      held.current = false
      start.current = { x: e.clientX, y: e.clientY }
      clear()
      timer.current = window.setTimeout(() => {
        held.current = true
        timer.current = undefined
        navigator.vibrate?.(10)
        onHold()
      }, HOLD_MS)
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!start.current) return
      if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > MOVE_PX) { clear(); start.current = null }
    },
    onPointerUp: () => {
      const wasTap = !!timer.current && !held.current
      clear()
      start.current = null
      if (wasTap) onTap()
    },
    // After a hold the sheet is open under the finger: stop the lift from "clicking" it closed
    onTouchEnd: (e: React.TouchEvent) => { if (held.current) e.preventDefault() },
    onPointerCancel: () => { clear(); start.current = null },
    onPointerLeave: () => { clear(); start.current = null },
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault()
      if (!held.current) { clear(); held.current = true; onHold() }
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap() }
      else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); onHold() }
    },
  }
}
