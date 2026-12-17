/* Extras: a meal with no plan. Send, remembered food, his own number, needs calories, remove and undo. */
import { describe, expect, test } from 'vitest'
import { addExtra, changeExtra, eatAsked, extraLine, extraName, extraRow, extraRows, extrasTotal, extraShort, kcalText, removeExtra, rowExtra, undoExtra, EXTRAS } from './extras'
import { remember, suggest } from './foods'
import { patchPending } from './useFoodQueue'
import { mergeJournal, stampJournal } from './merge'
import type { Extra, Journal } from './log'

const KEY = '2026-12-17'
const AT = 600   // 10 am
const empty = (): Journal => ({ start: '2026-12-01', joined: '2026-12-01', days: {} })
const extras = (j: Journal) => j.days[KEY].extras

describe('sending food', () => {
  test('new food is a row at once, waiting for its read; nothing else to do', () => {
    const s = addExtra(empty(), KEY, '2 gulab jamuns', AT)
    expect(extras(s.j)).toHaveLength(1)
    const x = extras(s.j)[0]
    expect(x).toMatchObject({ text: '2 gulab jamuns', at: AT, cat: 'other' })
    expect(x.kcal).toBeUndefined()
    expect(x.pending).toBeTruthy()
    expect(extraLine(x)).toEqual({ text: 'Calculating calories', tone: 'busy' })
    // The header waits for it; nothing counts yet
    expect(extrasTotal(extraRows(s.j.days[KEY]))).toMatchObject({ kcal: 0, calculating: 1 })
    // Counted for the Extras sheet's suggestions
    expect(s.j.foods!['# gulab jamun'].uses![EXTRAS]).toBe(1)
  })

  test("the reader's answer lands on the row (as the queue does) and the total follows", () => {
    const s = addExtra(empty(), KEY, '2 gulab jamuns', AT)
    const id = extras(s.j)[0].pending!.id
    const j = patchPending(s.j, id, n => { const out = { ...n, kcal: 300, name: 'Gulab jamun', items: [{ name: 'Gulab jamun', kcal: 300 }] }; delete out.pending; return out })!
    const rows = extraRows(j.days[KEY])
    expect(rows[0]).toMatchObject({ text: '2 gulab jamuns', kcal: 300 })
    expect(extrasTotal(rows)).toMatchObject({ kcal: 300, approx: true, calculating: 0 })
    expect(extraLine(extras(j)[0]).text).toBe('~300 cal')
  })

  test('remembered food gets its number at once, with no read', () => {
    const j0 = remember(empty(), { words: 'masala chai', kcal: 90, from: 'reader' })
    const s = addExtra(j0, KEY, 'Masala chai', AT)
    const x = extras(s.j)[0]
    expect(x).toMatchObject({ kcal: 90 })
    expect(x.pending).toBeUndefined()
    expect(extraLine(x).text).toBe('~90 cal')
  })

  test('"210 cal" at the end is his own number: no read, no "~", and remembered as his', () => {
    const s = addExtra(empty(), KEY, 'protein bar 210 cal', AT)
    const x = extras(s.j)[0]
    expect(x).toMatchObject({ text: 'protein bar', kcal: 210, own: true })
    expect(x.pending).toBeUndefined()
    expect(extraLine(x).text).toBe('210 cal')
    expect(s.j.foods!['protein bar']).toMatchObject({ kcal: 210, from: 'him' })
    expect(extrasTotal(extraRows(s.j.days[KEY]))).toMatchObject({ kcal: 210, approx: false })
  })

  test('suggestions for extras: what he has added most, never what is already on the list', () => {
    let j = addExtra(empty(), KEY, 'masala chai 90 cal', AT).j
    j = addExtra(j, KEY, 'banana 105 cal', AT).j
    expect(suggest(j, EXTRAS, '', extraRows(j.days[KEY]).map(r => r.text))).toEqual([])
    const next = { ...j, days: {} }
    expect(suggest(next, EXTRAS, '', []).map(f => f.words).sort()).toEqual(['banana', 'masala chai'])
  })
})

describe('needs calories', () => {
  const stuck = (): Journal => {
    const s = addExtra(empty(), KEY, 'jalebi', AT)
    const id = extras(s.j)[0].pending!.id
    return patchPending(s.j, id, n => ({ ...n, pending: { ...n.pending!, stuck: true, failed: true } }))!
  }

  test('a read that gave up: "Needs calories", and it counts as nothing', () => {
    const j = stuck()
    expect(extraLine(extras(j)[0])).toEqual({ text: 'Needs calories', tone: 'needs' })
    expect(extrasTotal(extraRows(j.days[KEY]))).toMatchObject({ kcal: 0, needs: 1 })
  })

  test('he adds the number at the end of his words: his own, and the read is gone', () => {
    const j = stuck()
    const id = extras(j)[0].id!
    const s = changeExtra(j, KEY, id, 'jalebi 150 cal', AT)
    const x = extras(s.j)[0]
    expect(x).toMatchObject({ id, text: 'jalebi', kcal: 150, own: true, at: AT })
    expect(x.pending).toBeUndefined()
    expect(extrasTotal(extraRows(s.j.days[KEY]))).toMatchObject({ kcal: 150, needs: 0 })
  })
})

describe('changing and removing', () => {
  test('new words are read again; the row keeps its place and when it was eaten', () => {
    let j = addExtra(empty(), KEY, 'samosa 260 cal', AT).j
    j = addExtra(j, KEY, 'chai 90 cal', AT + 30).j
    const id = extras(j)[0].id!
    const s = changeExtra(j, KEY, id, '2 samosas', AT + 60)
    expect(extras(s.j).map(x => x.text)).toEqual(['2 samosas', 'chai'])
    expect(extras(s.j)[0]).toMatchObject({ id, at: AT })
    expect(extras(s.j)[0].pending).toBeTruthy()
  })

  test('the cross removes it, Undo brings it back as it was, in its place', () => {
    let j = addExtra(empty(), KEY, 'samosa 260 cal', AT).j
    j = addExtra(j, KEY, 'chai 90 cal', AT + 30).j
    const first = extras(j)[0]
    const s = removeExtra(j, KEY, first.id!, AT + 60)
    expect(extras(s.j).map(x => x.text)).toEqual(['chai'])
    expect(s.gone).toBeTruthy()
    const back = undoExtra(s.j, KEY, s.gone!, AT + 60)
    expect(extras(back)).toEqual(extras(j))
  })

  test('clearing the words is the cross', () => {
    const j = addExtra(empty(), KEY, 'samosa 260 cal', AT).j
    const s = changeExtra(j, KEY, extras(j)[0].id!, '   ', AT)
    expect(extras(s.j)).toEqual([])
    expect(s.gone?.row.text).toBe('samosa')
  })

  test('removed on one phone stays removed after merging; brought back with Undo, it comes back', () => {
    const t0 = 1_000
    const a0 = stampJournal(empty(), addExtra(empty(), KEY, 'samosa 260 cal', AT).j, t0)
    const removed = removeExtra(a0, KEY, extras(a0)[0].id!, AT)
    const a1 = stampJournal(a0, removed.j, t0 + 10)
    expect(extras(mergeJournal(a1, a0))).toEqual([])
    const a2 = stampJournal(a1, undoExtra(a1, KEY, removed.gone!, AT), t0 + 20)
    expect(extras(mergeJournal(a2, a0)).map(x => x.text)).toEqual(['samosa'])
  })
})

describe('old extras', () => {
  test('an old quick pick shows its group and size, with its number', () => {
    const x: Extra = { cat: 'sweets', size: 1, kcal: 300, at: AT, id: 'old' }
    expect(extraName(extraRow(x), x)).toBe('Sweets, a normal plate')
    expect(extraLine(x).text).toBe('~300 cal')
  })

  test('a row written back keeps what it was; new words drop the old size', () => {
    const x: Extra = { cat: 'sweets', size: 1, kcal: 300, at: AT, id: 'old' }
    expect(rowExtra(extraRow(x), x, 0)).toEqual(x)
    expect(rowExtra({ ...extraRow(x), text: 'kaju katli' }, x, 0).size).toBeUndefined()
  })

  test('the tile shows his words, short, without brackets', () => {
    const x: Extra = { cat: 'other', text: 'poha (with peanuts)', kcal: 250, at: AT, id: 'p' }
    expect(extraShort(x)).toBe('Poha')
  })
})

describe('one way to write a number', () => {
  test('the reader\'s numbers with "~", his own without, in Indian grouping', () => {
    expect(kcalText(175)).toBe('~175 cal')
    expect(kcalText(210, true)).toBe('210 cal')
    expect(kcalText(1250.4)).toBe('~1,250 cal')
  })

  test('"I\'ll eat it" adds the asked food to extras with its number in', () => {
    const j = eatAsked(empty(), KEY, { words: '2 gulab jamuns', kcal: 300, own: false }, AT)
    const x = extras(j)[0]
    expect(x).toMatchObject({ text: '2 gulab jamuns', kcal: 300, at: AT })
    expect(x.pending).toBeUndefined()
    expect(extraLine(x).text).toBe('~300 cal')
    expect(j.foods!['# gulab jamun'].uses![EXTRAS]).toBe(1)
  })
})
