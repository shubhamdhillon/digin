/* The calendar's rules: no day under 28 days away, the arrows' limits, month lengths, weeks from Monday,
   the month it opens on, and closing without Done. */
import { describe, expect, test } from 'vitest'
import { canPick, closedWith, daysIn, earliestDay, firstMonth, lastMonth, monthGrid, openMonth, showBack, showForward, stepMonth } from './calendar'
import { dateDraft } from '../onboarding/finish'
import { defaultAnswers } from '../onboarding/answers'

const TODAY = '2026-12-19'   // earliest pick: 16 January 2027

describe('which days can be picked', () => {
  test('a dimmed day can\'t be picked: nothing under 28 days from today', () => {
    expect(earliestDay(TODAY)).toBe('2027-01-16')
    expect(canPick('2027-01-15', TODAY)).toBe(false)
    expect(canPick('2026-12-25', TODAY)).toBe(false)
    expect(canPick(TODAY, TODAY)).toBe(false)
    expect(canPick('2027-01-16', TODAY)).toBe(true)
    expect(canPick('2027-06-01', TODAY)).toBe(true)
    // In the first month, the days before the 16th are the dimmed ones
    const days = monthGrid(firstMonth(TODAY)).filter((k): k is string => k !== null)
    expect(days.filter(k => !canPick(k, TODAY))).toHaveLength(15)
  })
})

describe('the arrows', () => {
  test('back is hidden on the earliest month, and shown after it', () => {
    expect(firstMonth(TODAY)).toEqual({ y: 2027, m: 1 })
    expect(showBack({ y: 2027, m: 1 }, TODAY)).toBe(false)
    expect(showBack({ y: 2027, m: 2 }, TODAY)).toBe(true)
  })

  test('forward stops 2 years after the earliest month, hidden on the last one', () => {
    expect(lastMonth(TODAY)).toEqual({ y: 2029, m: 1 })
    expect(showForward({ y: 2028, m: 12 }, TODAY)).toBe(true)
    expect(showForward({ y: 2029, m: 1 }, TODAY)).toBe(false)
  })

  test('stepping crosses the year', () => {
    expect(stepMonth({ y: 2027, m: 12 }, 1)).toEqual({ y: 2028, m: 1 })
    expect(stepMonth({ y: 2027, m: 1 }, -1)).toEqual({ y: 2026, m: 12 })
  })
})

describe('the grid', () => {
  test('February has 28 days, or 29 in a leap year', () => {
    expect(daysIn(2027, 2)).toBe(28)
    expect(daysIn(2028, 2)).toBe(29)
    expect(monthGrid({ y: 2028, m: 2 }).filter(Boolean)).toHaveLength(29)
    expect(monthGrid({ y: 2027, m: 2 }).filter(Boolean)).toHaveLength(28)
    expect([1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(m => daysIn(2027, m))).toEqual([31, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31])
  })

  test('weeks start on Monday: blanks before the 1st', () => {
    // 1 January 2027 is a Friday: four blank days (Monday to Thursday)
    const jan = monthGrid({ y: 2027, m: 1 })
    expect(jan.slice(0, 5)).toEqual([null, null, null, null, '2027-01-01'])
    // 1 February 2027 is a Monday: no blanks
    expect(monthGrid({ y: 2027, m: 2 })[0]).toBe('2027-02-01')
    // 1 August 2027 is a Sunday: six blanks
    expect(monthGrid({ y: 2027, m: 8 }).indexOf('2027-08-01')).toBe(6)
  })
})

describe('opening and closing', () => {
  test("opens on the picked date's month, or the earliest month when none is picked or it's now too close", () => {
    expect(openMonth('2027-03-13', TODAY)).toEqual({ y: 2027, m: 3 })
    expect(openMonth(undefined, TODAY)).toEqual({ y: 2027, m: 1 })
    expect(openMonth('2027-01-02', TODAY)).toEqual({ y: 2027, m: 1 })
  })

  test('the You page opens on the saved date', () => {
    const saved = { ...defaultAnswers, goal: 'lose' as const, byDate: '2027-05-20' }
    const draft = dateDraft(saved)
    expect(draft.dateMode).toBe('fixed')
    expect(draft.byDate).toBe('2027-05-20')
    expect(openMonth(draft.byDate, TODAY)).toEqual({ y: 2027, m: 5 })
  })

  test('closing without Done keeps the old date; Done hands back the new one', () => {
    expect(closedWith('2027-03-13', '2027-04-02', 'close')).toBe('2027-03-13')
    expect(closedWith(undefined, '2027-04-02', 'close')).toBeUndefined()
    expect(closedWith('2027-03-13', '2027-04-02', 'done')).toBe('2027-04-02')
  })
})
