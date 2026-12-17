/*
  One rule for trying a food read again, used by the queue (food in the log,
  useFoodQueue) and by drafts (food added to a meal not logged yet, drafts.ts):

  - A failed try is tried again at once, then after 3 seconds, 30 seconds and 2 minutes.
    Until those are used up the row says "Calculating calories".
  - An "ok" answer with no foods in it is a failed try too (usableRead throws 'empty').
  - Offline isn't a try: it waits until the phone is back online ("Waiting for internet").
    After a day and a half offline it gives up anyway.
  - A refusal (400 or 402), or nothing left to read, won't change by asking again: it stops at once.
*/
import { ReadFoodError, usableRead, type FailKind, type FoodRead } from '../lib/readFood'

/** The wait before each automatic retry. Its length is the number of retries after the first try. */
export const RETRY_WAITS = [0, 3_000, 30_000, 120_000]
export const GIVE_UP_OFFLINE = 36 * 3600_000

export type Step =
  | { do: 'retry'; wait: number; tries: number }
  | { do: 'online'; tries: number }                  // wait for the internet; not counted as a try
  | { do: 'stop'; failed: boolean; tries: number }   // failed: the reader kept failing; otherwise it couldn't be read at all

/** What to do after a failed read. tries: failed tries counted before this one. */
export function afterFailure(kind: FailKind | 'gone' | undefined, tries: number, offlineFor = 0): Step {
  if (kind === 'gone' || kind === 'too-long') return { do: 'stop', failed: false, tries }
  if (kind === 'offline' && offlineFor < GIVE_UP_OFFLINE) return { do: 'online', tries }
  const n = tries + 1
  if (kind === 'rejected' || kind === 'offline' || n > RETRY_WAITS.length) return { do: 'stop', failed: true, tries: n }
  return { do: 'retry', wait: RETRY_WAITS[n - 1], tries: n }
}

/** An answer with foods in it, or a failed try ('empty') */
export function answer(r: FoodRead): FoodRead {
  const ok = usableRead(r)
  if (!ok) throw new ReadFoodError('empty')
  return ok
}

export const kindOf = (e: unknown): FailKind | 'gone' =>
  e instanceof ReadFoodError ? e.kind : e instanceof Error && e.message === 'gone' ? 'gone' : 'failed'

export interface Runner {
  read: () => Promise<FoodRead>
  sleep: (ms: number) => Promise<void>
  /** Resolves when the phone is back online */
  online: () => Promise<void>
  /** A failed try was counted (saved, so a reload carries on from there) */
  onTry?: (tries: number) => void
  /** Each try as it starts, so it can be handed to the queue */
  onAttempt?: (attempt: Promise<FoodRead>) => void
  /** Stop after the try under way (he logged the meal: the queue carries on) */
  stopped?: () => boolean
  now?: () => number
}
export type Outcome = { ok: FoodRead } | { stuck: true; failed: boolean; tries: number } | { handedOver: true }

/** Reads, trying again by the rule above, until it has an answer or has given up. */
export async function readWithRetries(r: Runner, tries = 0, since = (r.now ?? Date.now)()): Promise<Outcome> {
  for (;;) {
    const attempt = r.read().then(answer)
    r.onAttempt?.(attempt)
    try {
      return { ok: await attempt }
    } catch (e) {
      if (r.stopped?.()) return { handedOver: true }
      const step = afterFailure(kindOf(e), tries, (r.now ?? Date.now)() - since)
      if (step.do === 'stop') return { stuck: true, failed: step.failed, tries: step.tries }
      if (step.tries !== tries) { tries = step.tries; r.onTry?.(tries) }
      if (step.do === 'online') await r.online()
      else await r.sleep(step.wait)
      if (r.stopped?.()) return { handedOver: true }
    }
  }
}
