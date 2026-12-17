/*
  The colours of the illustrations and icons (Art.tsx and its callers).
  Kept as hex, not CSS tokens: Art shades each icon from its one colour (a darker lower edge, a lighter
  upper one), which a CSS variable can't do. Every other colour on screen (text, fills, lines) is a
  semantic token in styles/tokens/semantic.css.
*/

/** The hues icons are drawn in */
export const HUE = {
  coral: '#F2552C',
  tomato: '#F2643A',
  orange: '#FF7A1A',
  ochre: '#E0913A',
  amber: '#F5A524',
  caramel: '#C98A4E',
  green: '#2FB344',
  mint: '#1AB18E',
  sky: '#2297F8',
  blue: '#3DA2FF',
  pink: '#F0428A',
  violet: '#9C88FF',
  lavender: '#AA9BF9',
  grey: '#A19FAB',
}

/** What each icon is drawn in, by what it stands for */
export const ICON = {
  workout: HUE.coral,
  rest: HUE.violet,
  walk: HUE.mint,
  water: HUE.sky,
  ask: HUE.tomato,
  extra: HUE.caramel,
  /** The app's own lavender: the finish flag, a toast's tick */
  accent: HUE.lavender,
  /** The lightning on a day that went off plan */
  offDay: HUE.amber,
}

/** Drawn on a lavender fill: the tick and the rest-day mark in a full day square */
export const INK = '#1B1440'

/** The nav bar's icons: the tab you're on, and the other */
export const NAV = { on: '#F4F1EA', off: '#5E5B66' }

/** The faint rest-day mark in a day square that isn't done */
export const FAINT = 'rgba(244, 241, 234, 0.32)'
/** An icon for something skipped or still waiting */
export const MUTED = '#6E6B76'
/** The flag, when no colour is given */
export const FLAG = '#77747F'
/** The empty part of the water drop */
export const DROP = '#2A2E38'
/** The coin on the plus button: its face (top to bottom of the gradient) and its side */
export const COIN = { top: '#B6A8FF', bottom: '#8B74FF', side: '#563FD4' }
