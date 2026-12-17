/*
  "Can I eat this?": the answer, and what the sheet says while it waits.

  - Words he has had before answer at once, from the remembered number (foods.ts). So does his own
    number ("gulab jamun 150 cal").
  - Otherwise it asks the reader and waits, because the answer is the point. A failed try is tried
    again at once, then after 3 seconds; then it says so, and he can try again.
  - The answer is remembered, so asking again (or eating it) is instant. A food only asked about
    isn't eaten: it stays out of the suggestions until he logs it.
  No React here. The reader is passed in, so this can be tested.
*/
import { ReadFoodError, READER_VERSION, type FailKind, type FoodRead } from '../lib/readFood'
import type { FoodCat, Journal } from './log'
import { ownKcal } from './amount'
import { lookup, remember } from './foods'
import { rowsFromRead, SLOW_MS } from './meal'
import { answer, kindOf } from './retry'
import { evalDay, type Ctx } from './score'

/** What he asked about, with its number */
export interface AskAnswer {
  words: string
  kcal: number
  /** He gave the number himself: no "~" */
  own: boolean
  parts?: { name: string; kcal: number }[]
  cat?: FoodCat
  /** A lighter idea from the reader, when it costs */
  lighter?: string
}

/** The answer at once, with no read: his own number, or the remembered one */
export function fromMemory(j: Pick<Journal, 'foods' | 'itemKcal'>, typed: string): AskAnswer | null {
  const own = ownKcal(typed)
  if (own) return { words: own.words || 'Food', kcal: own.kcal, own: true }
  const words = typed.trim()
  const k = lookup(j, words)
  if (!k) return null
  return { words, kcal: k.kcal, own: k.own, ...(k.parts ? { parts: k.parts } : {}), ...(k.cat ? { cat: k.cat } : {}) }
}

/** The reader's answer for his words: one number, the sum of the foods found (the same as a row's) */
export function fromRead(words: string, r: FoodRead): AskAnswer {
  const row = rowsFromRead({ id: '', text: words }, r)[0]
  const items = r.items.map(i => ({ name: i.name, kcal: i.kcal }))
  return {
    words, kcal: row.kcal ?? Math.round(r.kcal), own: false, cat: r.cat,
    ...(items.length > 1 ? { parts: items } : {}), ...(r.lighter ? { lighter: r.lighter } : {}),
  }
}

/** Remembered for next time, as only asked about */
export const rememberAsked = (j: Journal, a: AskAnswer): Journal =>
  a.own ? j : remember(j, { words: a.words, kcal: a.kcal, from: 'reader', reader: READER_VERSION, asked: true, ...(a.parts ? { parts: a.parts } : {}), ...(a.cat ? { cat: a.cat } : {}) })

/** The quiet retries for asking: at once, then after 3 seconds */
export const ASK_WAITS = [0, 3000]

/** Asks the reader, trying again quietly. Offline, a refusal or words too long stop at once. */
export async function askReader(words: string, read: (text: string) => Promise<FoodRead>, sleep = (ms: number) => new Promise<void>(res => window.setTimeout(res, ms))): Promise<AskAnswer> {
  for (let n = 0; ; n++) {
    try {
      return fromRead(words, answer(await read(words)))
    } catch (e) {
      const kind = kindOf(e)
      if (kind === 'offline' || kind === 'rejected' || kind === 'too-long' || n >= ASK_WAITS.length) throw e instanceof ReadFoodError ? e : new ReadFoodError('failed')
      await sleep(ASK_WAITS[n])
    }
  }
}

/** The quiet line above the field. since: when he sent it (still waiting). failed: why the last ask didn't answer. */
export function askNote(s: { online: boolean; now: number; since?: number; failed?: FailKind | 'gone' }): string | null {
  if (!s.online || s.failed === 'offline') return "You're offline. Ask again when you're back."
  if (s.failed === 'too-long') return 'That was a long one. Say it in a few words.'
  if (s.failed === 'empty') return "That doesn't sound like food. Say what and how much."
  if (s.failed) return "Couldn't check that just now."
  if (s.since !== undefined && s.now - s.since >= SLOW_MS) return 'Taking longer.'
  return null
}

/** What eating this now would cost today, in the same words everywhere. */
export function askVerdict(ctx: Ctx, kcal: number): { cost: number; line: string } {
  const e = evalDay(ctx, ctx.today)
  const remaining = e.plan.meals.filter(m => !e.log.meals[m.id]).reduce((s, m) => s + m.kcal, 0)
  const projected = e.eaten + remaining
  const before = Math.max(0, projected - ctx.coach.target)
  const after = Math.max(0, projected + kcal - ctx.coach.target)
  const cost = (after - before) / ctx.coach.unit
  const line = cost < 0.1 ? 'That fits today.'
    : cost < 0.35 ? 'That would cost a little.'
    : cost < 0.65 ? 'That would cost about half a day.'
    : cost < 1.5 ? 'That would cost about a day.'
    : `That would cost about ${Math.round(cost)} days.`
  return { cost, line }
}
