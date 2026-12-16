/*
  First visit to Today: a short tour. The screen dims and blurs, one part
  stays clear, and a card says what it does. Next, Next, Got it.
  Taps on the clear part do nothing during the tour, so nothing gets logged by accident.
*/
import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { useSwipeNav } from '../lib/swipeNav'

export interface TourStep { target: string; title: string; line: string; radius: number }

interface Rect { x: number; y: number; w: number; h: number }

const PAD = 6

export function Tour({ steps, onDone }: { steps: TourStep[]; onDone: () => void }) {
  const [i, setI] = useState(0)
  const [rect, setRect] = useState<Rect | null>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  useSwipeNav({ block: true, dismiss: onDone })
  const step = steps[i]

  const measure = useCallback(() => {
    const host = document.querySelector<HTMLElement>('.home')
    const el = document.querySelector<HTMLElement>(step.target)
    if (!host || !el) { setRect(null); return }
    const h = host.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    setBox({ w: h.width, h: h.height })
    setRect({ x: r.left - h.left - PAD, y: r.top - h.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 })
  }, [step])

  // Bring the part into view (the nav is always visible), then measure it
  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>(step.target)
    if (el && !el.closest('.nav')) el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
    measure()
  }, [step, measure])

  useEffect(() => {
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [measure])

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onDone() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onDone])

  const last = i === steps.length - 1
  const next = () => (last ? onDone() : setI(i + 1))

  if (!rect || !box.w) return null
  const r = Math.min(step.radius + PAD, rect.h / 2)
  const hole = `M${rect.x + r},${rect.y} H${rect.x + rect.w - r} A${r},${r} 0 0 1 ${rect.x + rect.w},${rect.y + r} V${rect.y + rect.h - r} A${r},${r} 0 0 1 ${rect.x + rect.w - r},${rect.y + rect.h} H${rect.x + r} A${r},${r} 0 0 1 ${rect.x},${rect.y + rect.h - r} V${rect.y + r} A${r},${r} 0 0 1 ${rect.x + r},${rect.y} Z`
  const clip = `path(evenodd, 'M0,0 H${box.w} V${box.h} H0 Z ${hole}')`
  // The card goes below the clear part if there is room, otherwise above it
  const below = rect.y + rect.h + 190 < box.h
  const cardTop = below ? rect.y + rect.h + 14 : undefined
  const cardBottom = below ? undefined : box.h - rect.y + 14
  const arrowX = Math.min(Math.max(rect.x + rect.w / 2, 40), box.w - 40)

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label={step.title}>
      <div className="tour__catch" />
      <div className="tour__dim" style={{ clipPath: clip, WebkitClipPath: clip }} />
      <div className="tour__ring" style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, borderRadius: r }} />
      <div className="tour__card" key={i} style={{ top: cardTop, bottom: cardBottom }}>
        <span className={`tour__arrow ${below ? 'is-up' : 'is-down'}`} style={{ left: arrowX - 7 - 16 }} />
        <h2 className="tour__title">{step.title}</h2>
        <p className="tour__line">{step.line}</p>
        <div className="tour__foot">
          <span className="tour__dots" aria-label={`${i + 1} of ${steps.length}`}>
            {steps.map((_, k) => <i key={k} className={k === i ? 'is-on' : ''} />)}
          </span>
          {!last && <button className="tour__skip" onClick={onDone}>Skip</button>}
          <button className="tour__next" onClick={next}>{last ? 'Got it' : 'Next'}</button>
        </div>
      </div>
    </div>
  )
}
