/* Can I eat this: remembered answers, the reader's answer, slow, offline, and asked food kept out of suggestions. */
import { describe, expect, test } from 'vitest'
import { ASK_WAITS, askNote, askReader, fromMemory, rememberAsked } from './ask'
import { remember, suggest, used } from './foods'
import { mergeFood } from './merge'
import { ReadFoodError, type FoodRead } from '../lib/readFood'
import type { Journal } from './log'

const empty = (): Journal => ({ start: '2026-12-01', joined: '2026-12-01', days: {} })
const read = (kcal: number, items = [{ name: 'Gulab jamun', kcal }]): FoodRead =>
  ({ ok: true, notFood: false, name: 'Gulab jamun', cat: 'sweets', kcal, items } as unknown as FoodRead)
const noSleep = () => Promise.resolve()

describe('remembered answers', () => {
  test('words he has had before answer at once, with no read', () => {
    const j = remember(empty(), { words: '2 gulab jamuns', kcal: 300, from: 'reader' })
    expect(fromMemory(j, '2 gulab jamuns')).toMatchObject({ words: '2 gulab jamuns', kcal: 300, own: false })
    // Another count of the same thing needs no read either
    expect(fromMemory(j, '1 gulab jamun')).toMatchObject({ kcal: 150 })
    expect(fromMemory(empty(), 'jalebi')).toBeNull()
  })

  test('his own number answers at once, without "~"', () => {
    expect(fromMemory(empty(), 'protein bar 210 cal')).toEqual({ words: 'protein bar', kcal: 210, own: true })
  })

  test("the reader's answer is remembered, so asking again is instant", () => {
    const j = rememberAsked(empty(), { words: 'jalebi', kcal: 150, own: false })
    expect(fromMemory(j, 'jalebi')).toMatchObject({ kcal: 150 })
  })

  test('food only asked about is not suggested until he logs it', () => {
    let j = rememberAsked(empty(), { words: 'jalebi', kcal: 150, own: false })
    expect(suggest(j, 'extras', 'jal', [])).toEqual([])
    j = used(j, 'jalebi', 'extras')
    expect(suggest(j, 'extras', 'jal', []).map(f => f.words)).toEqual(['jalebi'])
  })

  test('asking about food he has logged before keeps it suggested', () => {
    let j = used(remember(empty(), { words: 'jalebi', kcal: 150, from: 'reader' }), 'jalebi', 'extras')
    j = rememberAsked(j, { words: 'jalebi', kcal: 160, own: false })
    expect(suggest(j, 'extras', 'jal', []).map(f => f.words)).toEqual(['jalebi'])
  })

  test('merged with a phone that logged it: no longer only asked about', () => {
    const asked = rememberAsked(empty(), { words: 'jalebi', kcal: 150, own: false }).foods!.jalebi
    const logged = used(remember(empty(), { words: 'jalebi', kcal: 150, from: 'reader' }), 'jalebi', 'extras').foods!.jalebi
    expect(mergeFood(asked, logged)?.asked).toBeUndefined()
    expect(mergeFood({ ...asked, t: 5 }, { ...asked, t: 9 })?.asked).toBe(true)
  })
})

describe('asking the reader', () => {
  test('one number, the sum of the foods found, with the foods kept', async () => {
    const a = await askReader('gulab jamun and rabri', () => Promise.resolve(read(450, [{ name: 'Gulab jamun', kcal: 150 }, { name: 'Rabri', kcal: 300 }])), noSleep)
    expect(a).toMatchObject({ words: 'gulab jamun and rabri', kcal: 450, own: false })
    expect(a.parts?.map(p => p.name)).toEqual(['Gulab jamun', 'Rabri'])
  })

  test('a failed try is tried again quietly, at once and after 3 seconds', async () => {
    const waits: number[] = []
    let n = 0
    const a = await askReader('jalebi', () => (++n < 3 ? Promise.reject(new ReadFoodError('failed')) : Promise.resolve(read(150))), ms => { waits.push(ms); return noSleep() })
    expect(a.kcal).toBe(150)
    expect(waits).toEqual(ASK_WAITS)
  })

  test('an empty answer is a failed try too', async () => {
    let n = 0
    const a = await askReader('jalebi', () => Promise.resolve(++n === 1 ? read(0, []) : read(150)), noSleep)
    expect(a.kcal).toBe(150)
    expect(n).toBe(2)
  })

  test('after the retries, it says so', async () => {
    let n = 0
    const out = askReader('jalebi', () => { n++; return Promise.reject(new ReadFoodError('failed')) }, noSleep)
    await expect(out).rejects.toMatchObject({ kind: 'failed' })
    expect(n).toBe(ASK_WAITS.length + 1)
    expect(askNote({ online: true, now: 0, failed: 'failed' })).toBe("Couldn't check that just now.")
  })

  test('offline stops at once, with no retries', async () => {
    let n = 0
    const out = askReader('jalebi', () => { n++; return Promise.reject(new ReadFoodError('offline')) }, noSleep)
    await expect(out).rejects.toMatchObject({ kind: 'offline' })
    expect(n).toBe(1)
  })
})

describe('what it says while it waits', () => {
  test('nothing at first; "Taking longer." after 8 seconds', () => {
    expect(askNote({ online: true, now: 1000, since: 0 })).toBeNull()
    expect(askNote({ online: true, now: 7999, since: 0 })).toBeNull()
    expect(askNote({ online: true, now: 8000, since: 0 })).toBe('Taking longer.')
  })

  test("offline: it says so, before he asks and after", () => {
    expect(askNote({ online: false, now: 0 })).toBe("You're offline. Ask again when you're back.")
    expect(askNote({ online: true, now: 0, failed: 'offline' })).toBe("You're offline. Ask again when you're back.")
  })
})
