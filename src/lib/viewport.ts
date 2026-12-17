/*
  The part of the screen he can actually see while the keyboard is up.
  Read from window.visualViewport (its resize and scroll events), not the layout viewport:
  on iPhone Safari the layout viewport stays full height under the keyboard, and anything
  placed against it ends up behind the keyboard or pushed off the top of the screen.
*/
import { useEffect, useState } from 'react'

export interface Area { top: number; height: number }

/** The visible area while active, kept up to date. null when inactive, or when the browser can't tell. */
export function useVisibleArea(active: boolean): Area | null {
  const [area, setArea] = useState<Area | null>(null)
  useEffect(() => {
    const vv = typeof window === 'undefined' ? undefined : window.visualViewport
    if (!active || !vv) { setArea(null); return }
    const update = () => setArea(a => (a && a.top === vv.offsetTop && a.height === vv.height ? a : { top: vv.offsetTop, height: vv.height }))
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update) }
  }, [active])
  return area
}
