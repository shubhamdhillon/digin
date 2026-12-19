import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createHold, HOLD_MS } from './hold'

const timers = { set: (fn: () => void, ms: number) => setTimeout(fn, ms) as unknown as number, clear: (id: number) => clearTimeout(id) }
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('hold to delete', () => {
  test('letting go early does nothing, and says so (a quick tap)', () => {
    const done = vi.fn()
    const h = createHold(done, HOLD_MS, timers)
    h.press()
    vi.advanceTimersByTime(HOLD_MS - 1)
    expect(h.release()).toBe(true)
    vi.advanceTimersByTime(HOLD_MS * 2)
    expect(done).not.toHaveBeenCalled()
    expect(h.done()).toBe(false)
  })
  test('a full hold calls once, however long it is held after', () => {
    const done = vi.fn()
    const h = createHold(done, HOLD_MS, timers)
    h.press()
    vi.advanceTimersByTime(HOLD_MS)
    expect(done).toHaveBeenCalledOnce()
    h.press()                                   // a key repeating, or a second press
    vi.advanceTimersByTime(HOLD_MS * 3)
    expect(h.release()).toBe(false)             // not early: no "Keep holding."
    expect(done).toHaveBeenCalledOnce()
    expect(h.done()).toBe(true)
  })
  test('a second press while held does not restart the time', () => {
    const done = vi.fn()
    const h = createHold(done, HOLD_MS, timers)
    h.press()
    vi.advanceTimersByTime(1000)
    h.press()
    vi.advanceTimersByTime(500)
    expect(done).toHaveBeenCalledOnce()
  })
  test('let go, then held again in full: goes through once', () => {
    const done = vi.fn()
    const h = createHold(done, HOLD_MS, timers)
    h.press(); vi.advanceTimersByTime(1000); h.release()
    h.press(); vi.advanceTimersByTime(1000)
    expect(done).not.toHaveBeenCalled()
    vi.advanceTimersByTime(500)
    expect(done).toHaveBeenCalledOnce()
  })
  test('a release with no press is not a tap', () => {
    const h = createHold(vi.fn(), HOLD_MS, timers)
    expect(h.release()).toBe(false)
  })
})
