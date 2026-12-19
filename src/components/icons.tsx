/* Answer icons: Phosphor (MIT licence), filled weight, coloured by CSS.
   Only the filled drawings we use are bundled, so the app stays light.
   To add one: import its -fill.svg?raw below and add it to the map. */
import arrowsClockwise from '@phosphor-icons/core/assets/fill/arrows-clockwise-fill.svg?raw'
import barbell from '@phosphor-icons/core/assets/fill/barbell-fill.svg?raw'
import batteryEmpty from '@phosphor-icons/core/assets/fill/battery-empty-fill.svg?raw'
import batteryFull from '@phosphor-icons/core/assets/fill/battery-full-fill.svg?raw'
import batteryLow from '@phosphor-icons/core/assets/fill/battery-low-fill.svg?raw'
import batteryMedium from '@phosphor-icons/core/assets/fill/battery-medium-fill.svg?raw'
import bowlFood from '@phosphor-icons/core/assets/fill/bowl-food-fill.svg?raw'
import butterfly from '@phosphor-icons/core/assets/fill/butterfly-fill.svg?raw'
import calendarCheck from '@phosphor-icons/core/assets/fill/calendar-check-fill.svg?raw'
import carSimple from '@phosphor-icons/core/assets/fill/car-simple-fill.svg?raw'
import carrot from '@phosphor-icons/core/assets/fill/carrot-fill.svg?raw'
import clipboardText from '@phosphor-icons/core/assets/fill/clipboard-text-fill.svg?raw'
import cookingPot from '@phosphor-icons/core/assets/fill/cooking-pot-fill.svg?raw'
import drop from '@phosphor-icons/core/assets/fill/drop-fill.svg?raw'
import egg from '@phosphor-icons/core/assets/fill/egg-fill.svg?raw'
import fish from '@phosphor-icons/core/assets/fill/fish-fill.svg?raw'
import flame from '@phosphor-icons/core/assets/fill/flame-fill.svg?raw'
import footprints from '@phosphor-icons/core/assets/fill/footprints-fill.svg?raw'
import forkKnife from '@phosphor-icons/core/assets/fill/fork-knife-fill.svg?raw'
import genderFemale from '@phosphor-icons/core/assets/fill/gender-female-fill.svg?raw'
import genderMale from '@phosphor-icons/core/assets/fill/gender-male-fill.svg?raw'
import heartbeat from '@phosphor-icons/core/assets/fill/heartbeat-fill.svg?raw'
import houseLine from '@phosphor-icons/core/assets/fill/house-line-fill.svg?raw'
import leaf from '@phosphor-icons/core/assets/fill/leaf-fill.svg?raw'
import magicWand from '@phosphor-icons/core/assets/fill/magic-wand-fill.svg?raw'
import moped from '@phosphor-icons/core/assets/fill/moped-fill.svg?raw'
import sparkle from '@phosphor-icons/core/assets/fill/sparkle-fill.svg?raw'
import officeChair from '@phosphor-icons/core/assets/fill/office-chair-fill.svg?raw'
import personSimpleRun from '@phosphor-icons/core/assets/fill/person-simple-run-fill.svg?raw'
import personSimpleTaiChi from '@phosphor-icons/core/assets/fill/person-simple-tai-chi-fill.svg?raw'
import personSimpleWalk from '@phosphor-icons/core/assets/fill/person-simple-walk-fill.svg?raw'
import plant from '@phosphor-icons/core/assets/fill/plant-fill.svg?raw'
import repeat from '@phosphor-icons/core/assets/fill/repeat-fill.svg?raw'
import shuffle from '@phosphor-icons/core/assets/fill/shuffle-fill.svg?raw'
import sneakerMove from '@phosphor-icons/core/assets/fill/sneaker-move-fill.svg?raw'
import soccerBall from '@phosphor-icons/core/assets/fill/soccer-ball-fill.svg?raw'
import trainSimple from '@phosphor-icons/core/assets/fill/train-simple-fill.svg?raw'
import userCircle from '@phosphor-icons/core/assets/fill/user-circle-fill.svg?raw'
import usersThree from '@phosphor-icons/core/assets/fill/users-three-fill.svg?raw'

const svgs = {
  'arrows-clockwise': arrowsClockwise,
  'barbell': barbell,
  'battery-empty': batteryEmpty,
  'battery-full': batteryFull,
  'battery-low': batteryLow,
  'battery-medium': batteryMedium,
  'bowl-food': bowlFood,
  'butterfly': butterfly,
  'calendar-check': calendarCheck,
  'car-simple': carSimple,
  'carrot': carrot,
  'clipboard-text': clipboardText,
  'cooking-pot': cookingPot,
  'drop': drop,
  'egg': egg,
  'fish': fish,
  'flame': flame,
  'footprints': footprints,
  'fork-knife': forkKnife,
  'gender-female': genderFemale,
  'gender-male': genderMale,
  'heartbeat': heartbeat,
  'house-line': houseLine,
  'leaf': leaf,
  'magic-wand': magicWand,
  'moped': moped,
  'sparkle': sparkle,
  'office-chair': officeChair,
  'person-simple-run': personSimpleRun,
  'person-simple-tai-chi': personSimpleTaiChi,
  'person-simple-walk': personSimpleWalk,
  'plant': plant,
  'repeat': repeat,
  'shuffle': shuffle,
  'sneaker-move': sneakerMove,
  'soccer-ball': soccerBall,
  'train-simple': trainSimple,
  'user-circle': userCircle,
  'users-three': usersThree,
}
export type IconName = keyof typeof svgs

const inner = (raw: string) => raw.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')

/** Icons that show a real thing wear that thing's colour, the same on every
    screen (a leaf is green, a carrot is orange, a full battery is green).
    Icons with no colour of their own follow the list order set in CSS. */
const tone: Partial<Record<IconName, string>> = {
  'bowl-food': 'coral', 'fish': 'coral', 'battery-empty': 'coral', 'sparkle': 'coral',
  'carrot': 'orange', 'flame': 'orange',
  'egg': 'amber', 'office-chair': 'amber', 'magic-wand': 'amber', 'battery-low': 'amber', 'calendar-check': 'amber',
  'leaf': 'green', 'person-simple-run': 'green', 'battery-medium': 'green', 'battery-full': 'green', 'soccer-ball': 'green',
  'plant': 'mint',
  'drop': 'sky', 'barbell': 'sky', 'gender-male': 'sky', 'cooking-pot': 'sky',
  'heartbeat': 'pink', 'gender-female': 'pink',
  'butterfly': 'lavender', 'person-simple-walk': 'lavender', 'user-circle': 'lavender',
}

export function I({ name }: { name: IconName }) {
  const t = tone[name]
  return <svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" style={t ? { color: `var(--hue-${t})` } : undefined} dangerouslySetInnerHTML={{ __html: inner(svgs[name]) }} />
}

/** The tick used on chosen answers. */
export function Tick() {
  return (
    <svg viewBox="0 0 14 14" aria-hidden="true">
      <path d="M2.6 7.4l2.8 2.8 6-6.4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
