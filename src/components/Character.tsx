import { useEffect, useRef } from 'react'
import helloSvg from '../assets/character/hello.svg?raw'
import peekSvg from '../assets/character/peek.svg?raw'

/*
  The character from the app icon: a dark head, a coral headband, cream eyes.
  CharacterHello rises out of a faint glow, opens his eyes, then goes grateful (^ ^)
  with a small hop, bobs, blinks, and loops. CharacterPeek is the still head,
  for peeking over the edge of something.
*/

// Eye geometry in the drawing's units (see the icon drawing)
const EW = 114, EH = 102, GAP = 58, CX = 512, EB = 707
type Shape = [number, number][]
const SHUT: Shape = [[0, .07], [.5, .07], [1, .07], [1, 0], [.5, 0], [0, 0]]
const SOFT: Shape = [[0, 1], [.5, .9], [1, .78], [1, 0], [.5, 0], [0, 0]]
const GRATEFUL: Shape = [[0, .42], [.5, .92], [1, .42], [1, .12], [.5, .6], [0, .12]]

const mix = (a: Shape, b: Shape, k: number): Shape => a.map(([u, v], i) => [u + (b[i][0] - u) * k, v + (b[i][1] - v) * k])
const ease = (t: number) => (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)
const overshoot = (t: number) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2)
const seg = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)))
function points(shape: Shape, side: 0 | 1, dy: number) {
  const x0 = side ? CX + GAP / 2 : CX - GAP / 2 - EW
  return shape.map(([u, v]) => `${(side ? x0 + (1 - u) * EW : x0 + u * EW).toFixed(1)},${(EB - v * EH + dy).toFixed(1)}`).join(' ')
}

const LOOP = 4200
function frame(ms: number) {
  // The first time through he rises with his eyes shut. After that he stays up and loops from eyes open.
  const tt = ms < LOOP ? ms : 700 + ((ms - LOOP) % (LOOP - 700))
  let shape = ms < LOOP ? SHUT : SOFT
  shape = mix(shape, SOFT, ease(seg(tt, 500, 700)))
  shape = mix(shape, GRATEFUL, ease(seg(tt, 1500, 1700)))
  shape = mix(shape, SOFT, ease(seg(tt, 3300, 3500)))
  const blink = Math.sin(Math.PI * seg(tt, 3800, 3960))
  if (blink > 0) shape = shape.map(([u, v]) => [u, v * (1 - .9 * blink)])
  const rise = ms < LOOP ? (1 - overshoot(seg(tt, 0, 650))) * 70 : 0
  const hop = Math.sin(Math.PI * seg(tt, 1500, 1850)) * 14
  const bob = Math.sin(seg(tt, 1850, 3300) * Math.PI * 2) * 3
  const look = ease(seg(tt, 700, 1100)) * (1 - ease(seg(tt, 1500, 1700))) * -10
  return { shape, y: rise - hop + bob, look, opacity: ms < LOOP ? seg(tt, 0, 300) : 1 }
}

export function CharacterHello() {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const left = el.querySelector('#eL'), right = el.querySelector('#eR')
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const paint = (ms: number) => {
      const f = still ? { shape: GRATEFUL, y: 0, look: 0, opacity: 1 } : frame(ms)
      el.style.transform = `translateY(${f.y.toFixed(1)}px)`
      el.style.opacity = String(f.opacity)
      left?.setAttribute('points', points(f.shape, 0, f.look))
      right?.setAttribute('points', points(f.shape, 1, f.look))
    }
    if (still) { paint(0); return }
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => { paint(now - start); raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <div className="hello" aria-hidden="true">
      <div className="hello__glow" />
      <div className="hello__him" ref={box} dangerouslySetInnerHTML={{ __html: helloSvg }} />
    </div>
  )
}

export function CharacterPeek({ className }: { className?: string }) {
  return <div className={`peek ${className ?? ''}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: peekSvg }} />
}
