import { useEffect, useRef } from 'react'

/*
  The Dig In name: square letters drawn by hand (no font), leaning forward.
  The two dots of the i's are his eyes. They are small tall blocks, and every
  feeling is only a change in their shape (mood) or where they point (look).
  Every eye shape has the same six corners, so any mood turns smoothly into any other.
  His resting face is 'locked'. Sized by the width of whatever holds it.
*/
export type Mood = 'ready' | 'locked' | 'focused' | 'over' | 'happy' | 'content' | 'wink' | 'wow' | 'hmm' | 'worried' | 'sleepy' | 'proud'
export type Look = 'ahead' | 'down' | 'left' | 'right' | 'up'

const VIEW = '-46 42.00 398.00 214.00'
const LETTERS = 'M0.00,100.00 L45.00,100.00 L45.00,50.00 L68.00,50.00 L68.00,200.00 L0.00,200.00 ZM23.00,123.00 L45.00,123.00 L45.00,177.00 L23.00,177.00 Z M82.00,100.00 L105.00,100.00 L105.00,200.00 L82.00,200.00 Z M119.00,100.00 L187.00,100.00 L187.00,248.00 L119.00,248.00 L119.00,225.00 L164.00,225.00 L164.00,200.00 L119.00,200.00 ZM142.00,123.00 L164.00,123.00 L164.00,177.00 L142.00,177.00 Z M201.00,100.00 L224.00,100.00 L224.00,200.00 L201.00,200.00 Z M238.00,200.00 L238.00,100.00 L306.00,100.00 L306.00,200.00 L283.00,200.00 L283.00,123.00 L261.00,123.00 L261.00,200.00 Z'
const LEAN = 'translate(0 200) skewX(-12) translate(0 -200)'

/* Eye shapes, six corners each: top-outer, top-middle, top-inner, bottom-inner, bottom-middle, bottom-outer.
   u runs from the outer side (0) to the side facing the other eye (1); v from the bottom (0) to the top (1). */
const SHAPES: Record<Mood, [number, number][][]> = {"ready":[[[0,1],[0.5,1],[1,1],[1,0],[0.5,0],[0,0]],[[0,1],[0.5,1],[1,1],[1,0],[0.5,0],[0,0]]],"locked":[[[0,1],[0.5,0.82],[1,0.62],[1,0],[0.5,0],[0,0]],[[0,1],[0.5,0.82],[1,0.62],[1,0],[0.5,0],[0,0]]],"focused":[[[-0.05,0.62],[0.5,0.52],[1.05,0.42],[1.05,0.12],[0.5,0.12],[-0.05,0.12]],[[-0.05,0.62],[0.5,0.52],[1.05,0.42],[1.05,0.12],[0.5,0.12],[-0.05,0.12]]],"over":[[[0.72,0.94],[1.22,0.94],[1.72,0.94],[1.72,-0.06],[1.22,-0.06],[0.72,-0.06]],[[-0.72,0.94],[-0.21999999999999997,0.94],[0.28,0.94],[0.28,-0.06],[-0.21999999999999997,-0.06],[-0.72,-0.06]]],"happy":[[[-0.2,0.36],[0.5,0.96],[1.2,0.36],[0.92,0.06],[0.5,0.48],[0.08,0.06]],[[-0.2,0.36],[0.5,0.96],[1.2,0.36],[0.92,0.06],[0.5,0.48],[0.08,0.06]]],"content":[[[-0.18,0.32],[0.5,0.32],[1.18,0.32],[1.18,0.06],[0.5,0.06],[-0.18,0.06]],[[-0.18,0.32],[0.5,0.32],[1.18,0.32],[1.18,0.06],[0.5,0.06],[-0.18,0.06]]],"wink":[[[-0.18,0.3],[0.5,0.3],[1.18,0.3],[1.18,0.1],[0.5,0.1],[-0.18,0.1]],[[0,1],[0.5,1],[1,1],[1,0],[0.5,0],[0,0]]],"wow":[[[0.06,1.34],[0.5,1.34],[0.94,1.34],[0.94,-0.02],[0.5,-0.02],[0.06,-0.02]],[[0.06,1.34],[0.5,1.34],[0.94,1.34],[0.94,-0.02],[0.5,-0.02],[0.06,-0.02]]],"hmm":[[[0,0.48],[0.5,0.48],[1,0.48],[1,0],[0.5,0],[0,0]],[[0,0.48],[0.5,0.48],[1,0.48],[1,0],[0.5,0],[0,0]]],"worried":[[[0,0.64],[0.5,0.82],[1,1],[1,0],[0.5,0],[0,0]],[[0,0.64],[0.5,0.82],[1,1],[1,0],[0.5,0],[0,0]]],"sleepy":[[[-0.12,0.14],[0.5,0.14],[1.12,0.14],[1.12,0],[0.5,0],[-0.12,0]],[[-0.12,0.14],[0.5,0.14],[1.12,0.14],[1.12,0],[0.5,0],[-0.12,0]]],"proud":[[[-0.25,0.62],[0.5,1.28],[1.25,0.62],[0.96,0.3],[0.5,0.78],[0.04,0.3]],[[-0.25,0.62],[0.5,1.28],[1.25,0.62],[0.96,0.3],[0.5,0.78],[0.04,0.3]]]}
const EYE = { w: 26, h: 40, bottom: 88, centres: [93.5, 212.5] }
/* Where he looks, in the drawing's units */
const LOOK: Record<Look, [number, number]> = { ahead: [0, 0], down: [0, 9], left: [-15, 3], right: [15, 3], up: [6, -7] }

function points(mood: Mood, look: Look, eye: 0 | 1) {
  const [lx, ly] = LOOK[look]
  const cx = EYE.centres[eye]
  return SHAPES[mood][eye].flatMap(([u, v]) => [
    (eye === 0 ? cx - EYE.w / 2 + u * EYE.w : cx + EYE.w / 2 - u * EYE.w) + lx,
    EYE.bottom - v * EYE.h + ly,
  ])
}
const fmt = (p: number[], blink: number) => {
  const out: string[] = []
  for (let i = 0; i < p.length; i += 2) {
    const y = blink ? EYE.bottom - (EYE.bottom - p[i + 1]) * (1 - 0.88 * blink) : p[i + 1]
    out.push(`${p[i].toFixed(2)},${y.toFixed(2)}`)
  }
  return out.join(' ')
}
/* Quick, with a small overshoot, so a change of face snaps rather than slides */
const snap = (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2)

export default function Wordmark({ className, mood = 'locked', look = 'ahead', idle = true }:
  { className?: string; mood?: Mood; look?: Look; idle?: boolean }) {
  const eyes = [useRef<SVGPolygonElement>(null), useRef<SVGPolygonElement>(null)]
  const shown = useRef<number[][]>([points(mood, look, 0), points(mood, look, 1)])
  const blink = useRef(0)
  const raf = useRef(0)

  // Turn into the new face
  useEffect(() => {
    const from = shown.current.map(p => p.slice())
    const to = [points(mood, look, 0), points(mood, look, 1)]
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const ms = look !== 'ahead' && mood === 'locked' ? 190 : 230
    const t0 = performance.now()
    cancelAnimationFrame(raf.current)
    const step = (now: number) => {
      const t = reduce ? 1 : Math.min(1, (now - t0) / ms)
      const k = reduce ? 1 : snap(t)
      shown.current = from.map((p, e) => p.map((v, i) => v + (to[e][i] - v) * k))
      eyes.forEach((r, e) => r.current?.setAttribute('points', fmt(shown.current[e], blink.current)))
      if (t < 1) raf.current = requestAnimationFrame(step)
    }
    raf.current = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf.current)
  }, [mood, look])

  // Blink now and then while resting
  useEffect(() => {
    if (!idle || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let timer = 0, frame = 0
    const once = () => {
      const t0 = performance.now()
      const step = (now: number) => {
        const t = (now - t0) / 170
        blink.current = t < 0.4 ? t / 0.4 : Math.max(0, 1 - (t - 0.4) / 0.6)
        eyes.forEach((r, e) => r.current?.setAttribute('points', fmt(shown.current[e], blink.current)))
        if (t < 1) frame = requestAnimationFrame(step)
        else { blink.current = 0; timer = window.setTimeout(once, 3200 + Math.random() * 2800) }
      }
      frame = requestAnimationFrame(step)
    }
    timer = window.setTimeout(once, 1400)
    return () => { clearTimeout(timer); cancelAnimationFrame(frame); blink.current = 0 }
  }, [idle])

  return (
    <svg className={`wordmark${className ? ` ${className}` : ''}`} viewBox={VIEW} role="img" aria-label="Dig In">
      <g transform={LEAN}>
        <path className="wordmark__letters" d={LETTERS} fillRule="evenodd" />
        {[0, 1].map(e => <polygon key={e} ref={eyes[e]} className="wordmark__eye" points={fmt(shown.current[e], 0)} />)}
      </g>
    </svg>
  )
}
