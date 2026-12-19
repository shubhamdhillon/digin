import { afterEach, describe, expect, test, vi } from 'vitest'
import { catchUpReset, deleteAccount, deletedUser, exportData, resetNewer, startOver } from './account'
import { defaultAnswers } from '../onboarding/answers'
import { startDue } from '../today/tape'
import type { Journal } from '../today/log'

const WHO = 'a@b.c'
/* Everything on the phone before: his things, and the ones that aren't his */
const BEFORE: Record<string, string> = {
  [`digin.journal.v2.${WHO}`]: JSON.stringify({ start: '2026-11-01', joined: '2026-11-01', days: { '2026-11-02': {} } }),
  [`digin.drafts.v1.${WHO}`]: '{}',
  [`digin.setup.cache.${WHO}`]: '{}',
  [`digin.setup.unsent.${WHO}`]: '1',
  [`digin.journal.synced.${WHO}`]: '{}',
  'disc.setup.v3': '{}',
  'disc.setup.furthest': '9',
  'digin.tape.liftsAsked': '2026-12-18',
  'digin.water.last': '{}',
  // kept
  [`digin.name.${WHO}`]: 'Sam Kumar',
  'digin.tour.v1': '1',
  'digin.device': 'dev-1',
  'sb-x-auth-token': 'session',
}
const KEPT = [`digin.name.${WHO}`, 'digin.tour.v1', 'digin.device', 'sb-x-auth-token']

function phone() {
  const m = new Map(Object.entries(BEFORE))
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v) },
    removeItem: (k: string) => { m.delete(k) },
  })
  return m
}
afterEach(() => vi.unstubAllGlobals())

const at18 = new Date(2026, 11, 19, 18, 0)
const noVoice = () => Promise.resolve()

describe('start over', () => {
  test('the account fails: nothing on the phone is touched', async () => {
    const m = phone()
    const sync = vi.fn(() => Promise.resolve())
    const r = await startOver(WHO, { updateUser: () => Promise.resolve({ error: new Error('offline') }), sync, forgetVoice: noVoice, now: () => at18 })
    expect(r).toEqual({ ok: false, message: "Couldn't start over. Nothing was erased." })
    expect(Object.fromEntries(m)).toEqual(BEFORE)
    expect(sync).not.toHaveBeenCalled()
  })
  test('a thrown error counts as failing too', async () => {
    const m = phone()
    const r = await startOver(WHO, { updateUser: () => Promise.reject(new Error('x')), sync: () => Promise.resolve(), forgetVoice: noVoice })
    expect(r.ok).toBe(false)
    expect(Object.fromEntries(m)).toEqual(BEFORE)
  })
  test('it works: the account is cleared first, with the new era', async () => {
    phone()
    const calls: string[] = []
    const updateUser = vi.fn((d: Record<string, unknown>) => { calls.push('account'); return Promise.resolve({ error: null, d }) })
    const sync = vi.fn((_j: Journal) => { calls.push('sync'); return Promise.resolve() })
    await startOver(WHO, { updateUser, sync, forgetVoice: noVoice, now: () => at18 })
    expect(calls).toEqual(['account', 'sync'])
    expect(updateUser).toHaveBeenCalledWith({ setup: null, plan: null, resetAt: at18.getTime() })
    expect(sync.mock.calls[0][0].era).toBe(at18.getTime())
  })
  test('it works: exactly the listed keys are cleared, the others kept, and a fresh log saved', async () => {
    const m = phone()
    const voice = vi.fn(noVoice)
    const r = await startOver(WHO, { updateUser: () => Promise.resolve({ error: null }), sync: () => Promise.resolve(), forgetVoice: voice, now: () => at18 })
    expect(r.ok).toBe(true)
    expect(voice).toHaveBeenCalledOnce()
    expect([...m.keys()].sort()).toEqual([...KEPT, `digin.journal.v2.${WHO}`].sort())
    for (const k of KEPT) expect(m.get(k)).toBe(BEFORE[k])
    const j = JSON.parse(m.get(`digin.journal.v2.${WHO}`)!) as Journal
    expect(j).toEqual({ start: '2026-12-20', joined: '2026-12-19', days: {}, era: at18.getTime() })
  })
  test('a failed send of the fresh log still starts over: it goes on the next sync', async () => {
    phone()
    const r = await startOver(WHO, { updateUser: () => Promise.resolve({ error: null }), sync: () => Promise.reject(new Error('x')), forgetVoice: noVoice })
    expect(r.ok).toBe(true)
  })
  test('at 18:00 the plan starts tomorrow, and the start check is due that morning', async () => {
    phone()
    const r = await startOver(WHO, { updateUser: () => Promise.resolve({ error: null }), sync: () => Promise.resolve(), forgetVoice: noVoice, now: () => at18 })
    expect(r.journal!.start).toBe('2026-12-20')
    expect(startDue(r.journal!)).toBe('2026-12-20')
  })
  test('in the morning the plan starts today, and the start check is due tomorrow', async () => {
    phone()
    const r = await startOver(WHO, { updateUser: () => Promise.resolve({ error: null }), sync: () => Promise.resolve(), forgetVoice: noVoice, now: () => new Date(2026, 11, 19, 9, 0) })
    expect(r.journal!.start).toBe('2026-12-19')
    expect(startDue(r.journal!)).toBe('2026-12-20')
  })
})

describe('another device started over', () => {
  test('a reset newer than this log: it clears itself', () => {
    expect(resetNewer(2000, 1000)).toBe(true)
    expect(resetNewer(2000, undefined)).toBe(true)   // a log from before eras
  })
  test('the same era, an older one, or no reset: nothing happens', () => {
    expect(resetNewer(1000, 1000)).toBe(false)
    expect(resetNewer(500, 1000)).toBe(false)
    expect(resetNewer(undefined, 1000)).toBe(false)
    expect(resetNewer(undefined, undefined)).toBe(false)
    expect(resetNewer('2000', 0)).toBe(false)
  })
  test('catching up clears the same keys (the unsent plan included, so it is never sent) and starts a log in that era', () => {
    const m = phone()
    const j = catchUpReset(WHO, 5000, noVoice, at18)
    expect(m.has(`digin.setup.unsent.${WHO}`)).toBe(false)
    expect([...m.keys()].sort()).toEqual([...KEPT, `digin.journal.v2.${WHO}`].sort())
    expect(j.era).toBe(5000)
    expect(j.days).toEqual({})
  })
})

describe('delete account', () => {
  test('the account fails: nothing on the phone is touched, still signed in', async () => {
    const m = phone()
    const signOut = vi.fn(() => Promise.resolve())
    const r = await deleteAccount(WHO, { rpc: () => Promise.resolve({ error: { message: 'nope' } }), signOut, forgetVoice: noVoice })
    expect(r).toEqual({ ok: false, message: "Couldn't delete your account. Nothing was deleted." })
    expect(signOut).not.toHaveBeenCalled()
    expect(Object.fromEntries(m)).toEqual(BEFORE)
  })
  test('it works: signed out here, and everything of his leaves the phone', async () => {
    const m = phone()
    const signOut = vi.fn(() => Promise.resolve())
    const r = await deleteAccount(WHO, { rpc: () => Promise.resolve({ error: null }), signOut, forgetVoice: noVoice })
    expect(r.ok).toBe(true)
    expect(signOut).toHaveBeenCalledOnce()
    expect([...m.keys()].sort()).toEqual(['digin.tour.v1', 'digin.device', 'sb-x-auth-token'].sort())
  })
  test('the answer for an account that no longer exists', () => {
    expect(deletedUser({ code: 'user_not_found', status: 403, message: 'User from sub claim in JWT does not exist' })).toBe(true)
    expect(deletedUser({ status: 403, message: 'User from sub claim in JWT does not exist' })).toBe(true)
    expect(deletedUser({ message: 'Failed to fetch' })).toBe(false)
    expect(deletedUser({ status: 401, message: 'Invalid JWT' })).toBe(false)
    expect(deletedUser(null)).toBe(false)
  })
})

describe('a copy of his data', () => {
  test('one JSON file, named by the day, that parses back to what was saved', () => {
    const plan = { ...defaultAnswers, goal: 'lose' as const }
    const journal: Journal = { start: '2026-12-01', joined: '2026-12-01', days: {}, weights: { '2026-12-05': { kg: 84 } }, era: 7 }
    const f = exportData(plan, journal, WHO, '0.17.0', at18)
    expect(f.name).toBe('digin data 2026-12-19.json')
    expect(f.text).toContain('\n  "exportedAt"')   // pretty-printed
    const back = JSON.parse(f.text)
    expect(back).toEqual({ exportedAt: at18.toISOString(), email: WHO, version: '0.17.0', plan, journal })
  })
})
