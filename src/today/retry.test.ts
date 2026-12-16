import { describe, expect, test } from 'vitest'
import { ReadFoodError, type FoodRead } from '../lib/readFood'
import { afterFailure, readWithRetries, RETRY_WAITS, type Runner } from './retry'

const answer: FoodRead = { notFood: false, cat: 'home', items: [{ name: 'Egg bhurji', kcal: 210, protein: 18 }], kcal: 210, protein: 18 }

/** A reader that fails with these kinds in turn, then answers. Waits are recorded, not waited. */
function reader(fails: (ReadFoodError['kind'])[]) {
  const waits: number[] = []
  const tries: number[] = []
  let onlineCalls = 0
  let n = 0
  const r: Runner = {
    read: () => (n < fails.length ? Promise.reject(new ReadFoodError(fails[n++])) : (n++, Promise.resolve(answer))),
    sleep: ms => { waits.push(ms); return Promise.resolve() },
    online: () => { onlineCalls++; return Promise.resolve() },
    onTry: t => { tries.push(t) },
  }
  return { r, waits, tries, reads: () => n, online: () => onlineCalls }
}

describe('the retry rule', () => {
  test('5 seconds, 30 seconds, 2 minutes, then it gives up', () => {
    expect(RETRY_WAITS).toEqual([5_000, 30_000, 120_000])
    expect(afterFailure('busy', 0)).toEqual({ do: 'retry', wait: 5_000, tries: 1 })
    expect(afterFailure('failed', 1)).toEqual({ do: 'retry', wait: 30_000, tries: 2 })
    expect(afterFailure('timeout', 2)).toEqual({ do: 'retry', wait: 120_000, tries: 3 })
    expect(afterFailure('network', 3)).toEqual({ do: 'stop', failed: true, tries: 4 })
  })

  test('a refusal stops at once; offline waits and isn\'t counted', () => {
    expect(afterFailure('rejected', 0)).toEqual({ do: 'stop', failed: true, tries: 1 })
    expect(afterFailure('too-long', 0)).toMatchObject({ do: 'stop', failed: false })
    expect(afterFailure('offline', 2)).toEqual({ do: 'online', tries: 2 })
    expect(afterFailure('offline', 0, 40 * 3600_000)).toMatchObject({ do: 'stop', failed: true })
  })
})

describe('reading with retries', () => {
  test('fails once, succeeds on the retry: never gives up', async () => {
    const t = reader(['busy'])
    const out = await readWithRetries(t.r)
    expect(out).toEqual({ ok: answer })
    expect(t.waits).toEqual([5_000])
    expect(t.tries).toEqual([1])
  })

  test('fails every retry: gives up only after all of them', async () => {
    const t = reader(['failed', 'busy', 'timeout', 'failed'])
    const out = await readWithRetries(t.r)
    expect(out).toEqual({ stuck: true, failed: true, tries: 4 })
    expect(t.reads()).toBe(4)
    expect(t.waits).toEqual([5_000, 30_000, 120_000])
  })

  test('offline: waits for the internet, uses up no tries, then reads', async () => {
    const t = reader(['offline', 'offline'])
    const out = await readWithRetries(t.r)
    expect(out).toEqual({ ok: answer })
    expect(t.online()).toBe(2)
    expect(t.tries).toEqual([])
    expect(t.waits).toEqual([])
  })

  test('carries on from tries counted before a reload', async () => {
    const t = reader(['failed'])
    await readWithRetries(t.r, 2)
    expect(t.waits).toEqual([120_000])
  })

  test('a refused read stops at once', async () => {
    const t = reader(['rejected'])
    expect(await readWithRetries(t.r)).toEqual({ stuck: true, failed: true, tries: 1 })
    expect(t.waits).toEqual([])
  })

  test('logged while waiting to retry: stops, and the queue carries on', async () => {
    let stop = false
    const t = reader(['busy'])
    const out = await readWithRetries({ ...t.r, sleep: () => { stop = true; return Promise.resolve() }, stopped: () => stop })
    expect(out).toEqual({ handedOver: true })
  })
})
