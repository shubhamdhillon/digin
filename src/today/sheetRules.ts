/*
  Two rules for every sheet (Sheet.tsx), kept here with no React so they can be tested.

  - The tap that opens a sheet must not also tap inside it. A tile opens its sheet when the finger
    lifts, and the browser's click from that same tap lands on whatever is now under the finger.
    So for its first moments, clicks inside the sheet (or on its dim background) are ignored.
  - While he types, the sheet sits on the keyboard and is only as tall as its content,
    up to the part of the screen he can see.
*/
import type { Area } from '../lib/viewport'

/** How long after opening a click inside the sheet is ignored */
export const OPEN_GUARD_MS = 400

/** A click from the tap that opened the sheet: inside the sheet layer, before the guard is over */
export const strayClick = (openedAt: number, now: number, inside: boolean) => inside && now - openedAt < OPEN_GUARD_MS

/** The gap between the sheet and the edges of the visible area while he types */
export const TYPING_GAP = 8

/** Where the sheet sits while he types: its bottom just above the keyboard, as tall as its content up to the visible area */
export function typingBox(area: Area): { bottom: number; maxHeight: number } {
  return { bottom: Math.max(0, area.below) + TYPING_GAP, maxHeight: Math.max(0, area.height - 2 * TYPING_GAP) }
}
