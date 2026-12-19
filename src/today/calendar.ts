/*
  The calendar's rules, kept apart from the screen so they can be tested: which days can be picked, which month it opens
  on, how far the arrows go, and the grid of days (weeks start on Monday). Used by Calendar in kit.tsx.
  Dates are yyyy-mm-dd keys; a month is { y, m } with m from 1 to 12.
*/
import { addDays } from './log'

export interface Month { y: number; m: number }

/** The earliest day that can be picked: 28 days from today */
export const MIN_DAYS_AHEAD = 28
/** The forward arrow stops this many months after the earliest month */
export const MONTHS_AHEAD = 24

export const earliestDay = (today: string) => addDays(today, MIN_DAYS_AHEAD)
export const monthOf = (key: string): Month => ({ y: Number(key.slice(0, 4)), m: Number(key.slice(5, 7)) })
const index = (mo: Month) => mo.y * 12 + (mo.m - 1)
const fromIndex = (i: number): Month => ({ y: Math.floor(i / 12), m: (i % 12) + 1 })
export const keyOf = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

/** Days in a month: 28 to 31, February 29 in a leap year */
export const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate()

/** A day can be picked when it's at least 28 days from today */
export const canPick = (key: string, today: string) => key >= earliestDay(today)

export const firstMonth = (today: string) => monthOf(earliestDay(today))
export const lastMonth = (today: string) => fromIndex(index(firstMonth(today)) + MONTHS_AHEAD)
export const showBack = (mo: Month, today: string) => index(mo) > index(firstMonth(today))
export const showForward = (mo: Month, today: string) => index(mo) < index(lastMonth(today))
export const stepMonth = (mo: Month, by: number): Month => fromIndex(index(mo) + by)

/** The month it opens on: the picked date's, or the earliest month when nothing is picked or the date is now too close */
export function openMonth(picked: string | undefined, today: string): Month {
  if (!picked || !canPick(picked, today)) return firstMonth(today)
  const mo = monthOf(picked)
  return index(mo) > index(lastMonth(today)) ? lastMonth(today) : mo
}

/** The month's grid, weeks starting on Monday: null for the blank days before the 1st, then each day's key */
export function monthGrid(mo: Month): (string | null)[] {
  const lead = (new Date(mo.y, mo.m - 1, 1).getDay() + 6) % 7
  const days = Array.from({ length: daysIn(mo.y, mo.m) }, (_, i) => keyOf(mo.y, mo.m, i + 1))
  return [...Array<null>(lead).fill(null), ...days]
}

/** What the sheet hands back when it goes: the day picked with Done, or the old date when closed any other way */
export const closedWith = (saved: string | undefined, draft: string | undefined, how: 'done' | 'close') =>
  how === 'done' && draft ? draft : saved
