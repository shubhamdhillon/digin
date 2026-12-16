import { describe, expect, test } from 'vitest'
import { checkAll, checkFood, type Raw } from './checks.ts'
import { parseCsv, parseCsvRecords, toCsv } from './csv.ts'

/* Test rows only, not the food list. */
const row = (over: Raw = {}): Raw => ({
  id: 'f1', name: 'Test food', kind: 'raw', place: 'any', per: 'g', source: 'test', grade: 'B',
  kcal: '100', protein_g: '10', carbs_g: '10', fat_g: '2', ...over,
})
const lines = (rows: Raw[]) => rows.map((values, k) => ({ line: k + 2, values }))

describe('the test cases', () => {
  test('protein 30, carbs 60, fat 40 is rejected', () => {
    const r = checkFood(row({ kcal: '720', protein_g: '30', carbs_g: '60', fat_g: '40' }))
    expect(r.kind).toBe('rejected')
    expect(r.reasons.join()).toMatch(/more than 100 g/)
  })

  test('kcal 200 with protein 20, carbs 50, fat 20 is rejected', () => {
    const r = checkFood(row({ kcal: '200', protein_g: '20', carbs_g: '50', fat_g: '20' }))
    expect(r.kind).toBe('rejected')
    expect(r.reasons.join()).toMatch(/doesn't match/)
  })

  test('a dish at 793 kcal per 100 g is held for a look', () => {
    const r = checkFood(row({ kind: 'dish', kcal: '793', protein_g: '5', carbs_g: '30', fat_g: '64' }))
    expect(r.kind).toBe('look')
  })
})

describe('the rules on numbers', () => {
  test('a good row passes, and blank stays unknown (null), not zero', () => {
    const r = checkFood(row({ fibre_g: '', sodium_mg: ' ' }))
    expect(r.kind).toBeUndefined()
    expect(r.food?.fibre_g).toBeNull()
    expect(r.food?.sodium_mg).toBeNull()
    expect(r.food?.checked).toBe(false)
  })

  test('kcal over 900 is rejected', () => {
    expect(checkFood(row({ kcal: '901', protein_g: '', carbs_g: '', fat_g: '' })).kind).toBe('rejected')
  })

  test('alcohol counts at 7 kcal a gram in the same check', () => {
    // Whisky: 250 kcal, no protein, carbs or fat
    const whisky = { kind: 'packaged', per: 'ml', kcal: '250', protein_g: '0', carbs_g: '0', fat_g: '0' }
    expect(checkFood(row({ ...whisky, alcohol_g: '35' })).kind).toBeUndefined()
    expect(checkFood(row({ ...whisky, alcohol_g: '' })).kind).toBe('rejected')
  })

  test('under 20 kcal the 20% check is skipped', () => {
    expect(checkFood(row({ kcal: '15', protein_g: '0', carbs_g: '1', fat_g: '0' })).kind).toBeUndefined()
  })

  test('words where a number belongs, and unknown kinds and grades, are rejected', () => {
    expect(checkFood(row({ kcal: 'about 100' })).kind).toBe('rejected')
    expect(checkFood(row({ kind: 'snack' })).kind).toBe('rejected')
    expect(checkFood(row({ grade: 'F' })).kind).toBe('rejected')
    expect(checkFood(row({ grade: 'a' })).food?.grade).toBe('A')
  })
})

describe('names and portions', () => {
  const name = (over: Raw = {}): Raw => ({ food_id: 'f1', name: 'test food', lang: 'en', ...over })
  const portion = (over: Raw = {}): Raw => ({ food_id: 'f1', unit: 'bowl', label: '1 bowl', amount: '150', is_default: 'TRUE', ...over })

  test('a complete food passes with its name and default portion', () => {
    const r = checkAll(lines([row()]), lines([name()]), lines([portion()]))
    expect(r.counts.foods).toEqual({ read: 1, passed: 1, held: 0 })
    expect(r.held).toEqual([])
  })

  test('portion amounts must be more than 0 and under 1,500', () => {
    for (const amount of ['0', '1500', '-5', '']) {
      const r = checkAll(lines([row()]), lines([name()]), lines([portion(), portion({ amount, is_default: 'false' })]))
      expect(r.counts.food_portions.held).toBe(1)
    }
  })

  test('a food with no name, or no default portion, is held with its rows', () => {
    const noName = checkAll(lines([row()]), [], lines([portion()]))
    expect(noName.foods).toEqual([])
    expect(noName.held.map(h => h.table).sort()).toEqual(['food_portions', 'foods'])

    const noDefault = checkAll(lines([row()]), lines([name()]), lines([portion({ is_default: 'no' })]))
    expect(noDefault.foods).toEqual([])
    expect(noDefault.held.find(h => h.table === 'foods')?.reasons.join()).toMatch(/no default portion/)
  })

  test('a name for a food that is not in foods.csv is held', () => {
    const r = checkAll(lines([row()]), lines([name(), name({ food_id: 'f9', name: 'other' })]), lines([portion()]))
    expect(r.held[0].reasons.join()).toMatch(/no food with id “f9”/)
  })
})

describe('reading CSV from spreadsheet tools', () => {
  test('a BOM, CRLF line endings and Hindi text', () => {
    const t = parseCsv('﻿food_id,name,lang\r\nf1,पनीर,hi\r\nf1,paneer,en\r\n')
    expect(t.header).toEqual(['food_id', 'name', 'lang'])
    expect(t.rows.map(r => r.values.name)).toEqual(['पनीर', 'paneer'])
  })

  test('quoted fields with commas, doubled quotes and line breaks inside', () => {
    const recs = parseCsvRecords('id,note\r\nf1,"cooked, with ghee"\r\nf2,"the ""big"" one"\r\nf3,"line one\r\nline two"\r\nf4,last')
    expect(recs.map(r => r.fields)).toEqual([
      ['id', 'note'], ['f1', 'cooked, with ghee'], ['f2', 'the "big" one'], ['f3', 'line one\r\nline two'], ['f4', 'last'],
    ])
    // Each record keeps the line it started on, so the report points at the right row
    expect(recs.map(r => r.line)).toEqual([1, 2, 3, 4, 6])
  })

  test('blank lines and a missing last line ending are fine; short rows read as blank', () => {
    const t = parseCsv('a,b,c\n1,2\n\n4,5,6')
    expect(t.rows.map(r => r.values)).toEqual([{ a: '1', b: '2', c: '' }, { a: '4', b: '5', c: '6' }])
  })

  test('written files read back the same', () => {
    const rows = [{ id: 'f1', note: 'with, comma', name: 'दाल "tadka"' }, { id: 'f2', note: null, name: 'line\nbreak' }]
    const back = parseCsv(toCsv(['id', 'note', 'name'], rows)).rows.map(r => r.values)
    expect(back).toEqual([{ id: 'f1', note: 'with, comma', name: 'दाल "tadka"' }, { id: 'f2', note: '', name: 'line\nbreak' }])
  })
})
