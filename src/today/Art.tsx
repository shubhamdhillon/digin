/*
  Today's icons. Phosphor's filled drawings with two solid shades:
  a darker band along the lower right and a thin lighter edge top left.
  No gradients on icons (his call, 5 Dec): the gradient belongs to the lit tile.
*/
import { useId } from 'react'
import sunHorizon from '@phosphor-icons/core/assets/fill/sun-horizon-fill.svg?raw'
import coffee from '@phosphor-icons/core/assets/fill/coffee-fill.svg?raw'
import bowlFood from '@phosphor-icons/core/assets/fill/bowl-food-fill.svg?raw'
import orangeSlice from '@phosphor-icons/core/assets/fill/orange-slice-fill.svg?raw'
import cookingPot from '@phosphor-icons/core/assets/fill/cooking-pot-fill.svg?raw'
import moonStars from '@phosphor-icons/core/assets/fill/moon-stars-fill.svg?raw'
import barbell from '@phosphor-icons/core/assets/fill/barbell-fill.svg?raw'
import drop from '@phosphor-icons/core/assets/fill/drop-fill.svg?raw'
import pizza from '@phosphor-icons/core/assets/fill/pizza-fill.svg?raw'
import hamburger from '@phosphor-icons/core/assets/fill/hamburger-fill.svg?raw'
import popcorn from '@phosphor-icons/core/assets/fill/popcorn-fill.svg?raw'
import cake from '@phosphor-icons/core/assets/fill/cake-fill.svg?raw'
import pkg from '@phosphor-icons/core/assets/fill/package-fill.svg?raw'
import beerBottle from '@phosphor-icons/core/assets/fill/beer-bottle-fill.svg?raw'
import bowlSteam from '@phosphor-icons/core/assets/fill/bowl-steam-fill.svg?raw'
import forkKnife from '@phosphor-icons/core/assets/fill/fork-knife-fill.svg?raw'
import lightning from '@phosphor-icons/core/assets/fill/lightning-fill.svg?raw'
import sneakerMove from '@phosphor-icons/core/assets/fill/sneaker-move-fill.svg?raw'
import cookie from '@phosphor-icons/core/assets/fill/cookie-fill.svg?raw'
import { COIN, DROP, FLAG, ICON, INK, MUTED } from './palette'

const inner = (raw: string) => raw.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')

// Material Design "sleep" (Apache 2.0): three filled Zs stepping up
const ZZZ = '<path d="M23,12H17V10L20.39,6H17V4H23V6L19.62,10H23V12M15,16H9V14L12.39,10H9V8H15V10L11.62,14H15V16M7,20H1V18L4.39,14H1V12H7V14L3.62,18H7V20Z"/>'
const HOME = '<path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H14v-5h-4v5H5.5A1.5 1.5 0 0 1 4 19z"/>'

const P = (raw: string) => ({ body: inner(raw), u: 256 })
const ART = {
  'sun-horizon': P(sunHorizon), 'coffee': P(coffee), 'bowl-food': P(bowlFood), 'orange-slice': P(orangeSlice),
  'cooking-pot': P(cookingPot), 'moon-stars': P(moonStars), 'barbell': P(barbell), 'drop': P(drop),
  'pizza': P(pizza), 'hamburger': P(hamburger), 'popcorn': P(popcorn), 'cake': P(cake), 'package': P(pkg),
  'beer-bottle': P(beerBottle), 'bowl-steam': P(bowlSteam), 'fork-knife': P(forkKnife), 'lightning': P(lightning),
  'sneaker-move': P(sneakerMove), 'cookie': P(cookie),
  'zzz': { body: ZZZ, u: 24 }, 'home': { body: HOME, u: 24 },
}
export type ArtName = keyof typeof ART

export { MUTED }

/** A filled icon with a solid darker shade (lower right) and a thin light edge (upper left). */
export function Art({ name, color, size = 32, muted = false, plain = false }: { name: ArtName; color: string; size?: number; muted?: boolean; plain?: boolean }) {
  const id = useId().replace(/:/g, '')
  const { body, u } = ART[name]
  const fill = muted ? MUTED : color
  const d = 0.07 * u, h = 0.03 * u
  return (
    <svg viewBox={`0 0 ${u} ${u}`} width={size} height={size} aria-hidden="true" style={{ display: 'block', flex: 'none' }}>
      {!plain && (
        <defs>
          <mask id={`s${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width={u} height={u}>
            <g fill="#fff" dangerouslySetInnerHTML={{ __html: body }} />
            <g fill="#000" transform={`translate(${-d} ${-d})`} dangerouslySetInnerHTML={{ __html: body }} />
          </mask>
          <mask id={`h${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width={u} height={u}>
            <g fill="#fff" dangerouslySetInnerHTML={{ __html: body }} />
            <g fill="#000" transform={`translate(${h} ${h})`} dangerouslySetInnerHTML={{ __html: body }} />
          </mask>
        </defs>
      )}
      <g fill={fill} dangerouslySetInnerHTML={{ __html: body }} />
      {!plain && <rect width={u} height={u} fill="#000" fillOpacity={0.24} mask={`url(#s${id})`} />}
      {!plain && <rect width={u} height={u} fill="#fff" fillOpacity={0.18} mask={`url(#h${id})`} />}
    </svg>
  )
}

/** The water drop fills from the bottom, a step per bottle, with a small wave on top. */
export function WaterDrop({ level, size = 32, color = ICON.water }: { level: number; size?: number; color?: string }) {
  const id = useId().replace(/:/g, '')
  const { body, u } = ART.drop
  const top = 20, bottom = 236
  const y = bottom - (bottom - top) * Math.max(0, Math.min(1, level))
  const wave = level <= 0 ? '' : level >= 1
    ? `M0 0H${u}V${u}H0Z`
    : `M0 ${y} Q 40 ${y - 12} 80 ${y} T 160 ${y} T 240 ${y} T 320 ${y} V ${u} H 0 Z`
  const d = 0.07 * u, h = 0.03 * u
  return (
    <svg viewBox={`0 0 ${u} ${u}`} width={size} height={size} aria-hidden="true" style={{ display: 'block', flex: 'none' }}>
      <defs>
        <clipPath id={`c${id}`} dangerouslySetInnerHTML={{ __html: body }} />
        <mask id={`s${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width={u} height={u}>
          <g fill="#fff" dangerouslySetInnerHTML={{ __html: body }} />
          <g fill="#000" transform={`translate(${-d} ${-d})`} dangerouslySetInnerHTML={{ __html: body }} />
        </mask>
        <mask id={`h${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width={u} height={u}>
          <g fill="#fff" dangerouslySetInnerHTML={{ __html: body }} />
          <g fill="#000" transform={`translate(${h} ${h})`} dangerouslySetInnerHTML={{ __html: body }} />
        </mask>
      </defs>
      <g fill={DROP} dangerouslySetInnerHTML={{ __html: body }} />
      {wave && <g clipPath={`url(#c${id})`}><path className="drop-water" d={wave} fill={color} /></g>}
      <rect width={u} height={u} fill="#000" fillOpacity={0.24} mask={`url(#s${id})`} />
      <rect width={u} height={u} fill="#fff" fillOpacity={0.18} mask={`url(#h${id})`} />
    </svg>
  )
}

/** Journey's flag: a pole and a waving cloth with solid fold shades. */
export function Flag({ size = 28, color = FLAG }: { size?: number; color?: string }) {
  const id = useId().replace(/:/g, '')
  const dk = shade(color, -0.28), hi = shade(color, 0.25)
  const cloth = 'M17 9C26 4 34 15 43 11.5C48 9.6 52 8.8 57 10.5L57 35C52 33.6 48 34.6 43 36.5C34 40 26 29 17 34Z'
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" style={{ display: 'block' }}>
      <defs><clipPath id={`f${id}`}><path d={cloth} /></clipPath></defs>
      <g transform="rotate(-7 32 32)">
        <rect x="12" y="6" width="5.5" height="54" rx="2.75" fill={color} />
        <rect x="15" y="8" width="2.5" height="50" rx="1.25" fill={dk} />
        <path d={cloth} fill={color} />
        <g clipPath={`url(#f${id})`}>
          <path d="M30 0C33 14 36 26 33 46H46C48 30 47 16 44 0Z" fill={dk} />
          <path d="M17 4C26 0 34 11 43 7.5L43 13C34 16.5 26 6 17 11Z" fill={hi} />
        </g>
      </g>
    </svg>
  )
}

/** The plus: a fat lavender coin seen a little from above, like his reference nav bar. */
export function Coin({ width = 64 }: { width?: number }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg viewBox="0 0 64 44" width={width} aria-hidden="true" style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={COIN.top} /><stop offset="1" stopColor={COIN.bottom} /></linearGradient>
      </defs>
      <g className="coin__body">
        <ellipse cx="32" cy="28" rx="26" ry="9" fill="#000" opacity=".45" />
        <path d="M4,14 v9 a28,18 0 0 0 56,0 v-9z" fill={COIN.side} />
        <g className="coin__top">
          <ellipse cx="32" cy="14" rx="28" ry="18" fill={`url(#g${id})`} />
          <path d="M11,10 a22,12 0 0 1 42,0" fill="none" stroke="#fff" strokeOpacity=".38" strokeWidth="2" strokeLinecap="round" />
          <g transform="translate(32 14) scale(1 .66)" stroke="#fff" strokeWidth="5" strokeLinecap="round"><path d="M-9,0H9M0,-9V9" /></g>
        </g>
      </g>
    </svg>
  )
}

export function Check({ size = 15, color = INK }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden="true">
      <path d="M2.6 7.4l2.8 2.8 6-6.4" fill="none" stroke={color} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function shade(hex: string, amt: number): string {
  const n = hex.replace('#', '')
  const c = [0, 2, 4].map(i => parseInt(n.slice(i, i + 2), 16))
  const t = amt < 0 ? 0 : 255, a = Math.abs(amt)
  return '#' + c.map(v => Math.round(v + (t - v) * a).toString(16).padStart(2, '0')).join('')
}
