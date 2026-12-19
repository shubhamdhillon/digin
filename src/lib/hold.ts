/*
  A press that has to be held: 1.5 s to go through. Letting go early empties it and does nothing.
  Used by the kit's HoldButton (Delete account). The timers are passed in, so it can be tested without a screen.
*/

export const HOLD_MS = 1500

export interface Timers {
  set: (fn: () => void, ms: number) => number
  clear: (id: number) => void
}
const browser: Timers = { set: (fn, ms) => window.setTimeout(fn, ms), clear: id => window.clearTimeout(id) }

export interface Hold {
  /** A finger or a key goes down */
  press: () => void
  /** It comes up. True when it came up before the hold was done (letting go early: nothing happens) */
  release: () => boolean
  /** Whether the hold went all the way */
  done: () => boolean
}

/** onDone is called once, when a press has been held for the whole time */
export function createHold(onDone: () => void, ms = HOLD_MS, timers: Timers = browser): Hold {
  let timer: number | null = null
  let finished = false
  return {
    press() {
      if (finished || timer !== null) return
      timer = timers.set(() => { timer = null; finished = true; onDone() }, ms)
    },
    release() {
      if (timer === null) return false
      timers.clear(timer)
      timer = null
      return true
    },
    done: () => finished,
  }
}
