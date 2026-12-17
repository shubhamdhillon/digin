/* The tap that opens a sheet never taps inside it; while typing, the sheet sits on the keyboard at its content's height. */
import { describe, expect, test } from 'vitest'
import { OPEN_GUARD_MS, strayClick, typingBox, TYPING_GAP } from './sheetRules'

describe('the tap that opened the sheet', () => {
  test('a click inside the sheet in its first 400 ms is ignored', () => {
    expect(OPEN_GUARD_MS).toBe(400)
    expect(strayClick(1000, 1000, true)).toBe(true)
    expect(strayClick(1000, 1399, true)).toBe(true)
  })
  test('from 400 ms on, clicks work', () => {
    expect(strayClick(1000, 1400, true)).toBe(false)
    expect(strayClick(1000, 5000, true)).toBe(false)
  })
  test('clicks outside the sheet are never touched', () => {
    expect(strayClick(1000, 1001, false)).toBe(false)
  })
})

describe('the sheet while typing', () => {
  test('its bottom sits just above the keyboard, and it may grow up to the visible area', () => {
    // iPhone: an 844 px page, the keyboard taking the bottom 336 px
    expect(typingBox({ top: 0, height: 508, below: 336 })).toEqual({ bottom: 336 + TYPING_GAP, maxHeight: 508 - 2 * TYPING_GAP })
  })
  test('when the keyboard shrinks the page itself (Android), it sits at the bottom', () => {
    expect(typingBox({ top: 0, height: 500, below: 0 })).toEqual({ bottom: TYPING_GAP, maxHeight: 500 - 2 * TYPING_GAP })
  })
})
