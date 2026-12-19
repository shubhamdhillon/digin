/*
  Start over, Delete account, and a copy of his data.

  Start over, in this order: the account first (setup and plan cleared, resetAt stamped); if that fails nothing on the
  phone is touched. Then a fresh log with the new era, saved and sent. Then the rest of him leaves this phone.
  Kept on the phone: the sign-in, his name, the tour, the device id (and the splash and install card, which aren't his).

  Another device catches up two ways: the account's resetAt is newer than its log's era (read when Home opens, before
  any unsent plan is sent), or a sync brings back a log from a newer era. Either way it clears itself the same way.

  Delete: the database function deletes the account, and the journal and feedback go with it (on delete cascade).
  Then this phone signs out and forgets him.
*/
import type { Answers } from '../onboarding/answers'
import { clearAnswers } from '../onboarding/answers'
import { forgetJournal, freshJournal, saveJournal, todayKey, type Journal } from '../today/log'
import { forgetDrafts } from '../today/drafts'
import { forgetWaterLast } from '../today/water'

/* His keys on the phone */
export const CACHE = (who: string) => `digin.setup.cache.${who || 'me'}`
export const UNSENT = (who: string) => `digin.setup.unsent.${who || 'me'}`
export const NAME = (who: string) => `digin.name.${who || 'me'}`
export const MARK = (who: string) => `digin.journal.synced.${who || 'me'}`
/** The day the lifts were last asked for after a workout: once a day at most, on this phone */
export const LIFTS_ASKED = 'digin.tape.liftsAsked'

const remove = (keys: string[]) => { try { for (const k of keys) localStorage.removeItem(k) } catch { /* ignore */ } }

/** Everything of his on this phone except the log, the sign-in and his name: drafts, water's last size, voice
    recordings, the answers cache, the unsent mark, the sync mark, the setup draft, and the lifts prompt day */
function clearRest(who: string, forgetVoice: () => Promise<void>) {
  forgetDrafts(who)
  forgetWaterLast()
  void forgetVoice()
  clearAnswers()
  remove([CACHE(who), UNSENT(who), MARK(who), LIFTS_ASKED])
}

/** Signing out (or a deleted account): everything that is this person's leaves the phone. The account keeps it all
    (unless it was deleted). Kept: the device id, the tour, the install card and the splash, which aren't his. */
export function forgetPerson(who: string, forgetVoice: () => Promise<void>) {
  forgetJournal(who)
  clearRest(who, forgetVoice)
  remove([NAME(who)])
}

/** This phone is from before a start over made elsewhere: it clears itself and starts a fresh log in that era */
export function catchUpReset(who: string, era: number, forgetVoice: () => Promise<void>, now = new Date()): Journal {
  clearRest(who, forgetVoice)
  forgetJournal(who)
  const j = freshJournal(now, era)
  saveJournal(who, j)
  return j
}

/** The account was reset after this phone's log began: resetAt is newer than its era (missing: 0) */
export function resetNewer(resetAt: unknown, era: number | undefined): resetAt is number {
  return typeof resetAt === 'number' && resetAt > (era ?? 0)
}

export type Result = { ok: true } | { ok: false; message: string }

export interface StartOverDeps {
  /** Saves to the account's metadata (supabase.auth.updateUser) */
  updateUser: (data: Record<string, unknown>) => Promise<{ error: unknown }>
  /** Sends the fresh log to the account. If it fails, the log goes on the next sync (its newer era wins). */
  sync: (j: Journal) => Promise<unknown>
  forgetVoice: () => Promise<void>
  now?: () => Date
}

export async function startOver(who: string, deps: StartOverDeps): Promise<Result & { journal?: Journal }> {
  const now = deps.now?.() ?? new Date()
  const era = now.getTime()
  // The account first. If it fails, nothing here is touched.
  const { error } = await deps.updateUser({ setup: null, plan: null, resetAt: era }).catch(e => ({ error: e }))
  if (error) return { ok: false, message: "Couldn't start over. Nothing was erased." }
  const journal = freshJournal(now, era)
  saveJournal(who, journal)
  await deps.sync(journal).catch(() => null)
  clearRest(who, deps.forgetVoice)
  return { ok: true, journal }
}

export interface DeleteDeps {
  /** The database function delete_my_account (supabase.rpc) */
  rpc: () => Promise<{ error: unknown }>
  /** Signs out on this phone only */
  signOut: () => Promise<unknown>
  forgetVoice: () => Promise<void>
}

export async function deleteAccount(who: string, deps: DeleteDeps): Promise<Result> {
  const { error } = await deps.rpc().catch(e => ({ error: e }))
  if (error) return { ok: false, message: "Couldn't delete your account. Nothing was deleted." }
  await deps.signOut().catch(() => null)
  forgetPerson(who, deps.forgetVoice)
  return { ok: true }
}

/** The account behind the session is gone (deleted on another device): the answer getUser gives */
export function deletedUser(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const e = error as { code?: string; message?: string; status?: number }
  return e.code === 'user_not_found' || /user (from sub claim in jwt )?does not exist|user not found/i.test(e.message ?? '')
}

/* ---------- A copy of his data ---------- */

export function exportData(plan: Answers, journal: Journal, email: string, version: string, now = new Date()): { name: string; text: string } {
  return {
    name: `digin data ${todayKey(now)}.json`,
    text: JSON.stringify({ exportedAt: now.toISOString(), email, version, plan, journal }, null, 2),
  }
}

/** Hands the file to the phone's share sheet when it offers one (iPhone home-screen apps), otherwise downloads it.
    It never leaves the phone except where he sends it. */
export async function shareOrDownload(file: { name: string; text: string }): Promise<void> {
  const blob = new Blob([file.text], { type: 'application/json' })
  const f = typeof File !== 'undefined' ? new File([blob], file.name, { type: 'application/json' }) : null
  if (f && navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f], title: file.name }); return } catch (e) {
      if ((e as Error).name === 'AbortError') return   // he closed the share sheet
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
