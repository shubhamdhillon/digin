/*
  Sends the log to the signed-in account (the journals table) and brings back
  what other devices added. The account's copy is always merged with this
  device's, never written over it, so a first sync uploads what's here.

  Two devices saving at once: each save only goes through if the row is still
  at the version it read (rev). If not, it reads again, merges and retries.
*/
import { supabase } from './supabase'
import { mergeJournal, sameJournal } from '../today/merge'
import type { Journal } from '../today/log'

interface Row { data: unknown; rev: number }

/** The combined log, or null when the account couldn't be reached (signed out, offline, table missing). */
export async function syncJournal(local: Journal): Promise<Journal | null> {
  if (!supabase) return null
  const { data: auth } = await supabase.auth.getSession()
  const uid = auth.session?.user.id
  if (!uid) return null

  for (let tries = 0; tries < 4; tries++) {
    const { data: row, error } = await supabase.from('journals').select('data, rev').eq('user_id', uid).maybeSingle<Row>()
    if (error) return null

    if (!row) {
      const { error: e } = await supabase.from('journals').insert({ user_id: uid, data: local })
      if (!e) return local
      if (e.code === '23505') continue   // another device created it first: read that and merge
      // Anything else, a deleted account included (23503: no such user), stops here: null, never a retry loop
      return null
    }

    const merged = mergeJournal(local, row.data)
    if (sameJournal(merged, row.data as Journal)) return merged   // nothing new to send
    const { data: saved, error: e } = await supabase.from('journals')
      .update({ data: merged, rev: row.rev + 1, updated_at: new Date().toISOString() })
      .eq('user_id', uid).eq('rev', row.rev)
      .select('rev')
    if (e) return null
    if (saved?.length) return merged
    // Another device saved in between: go round again
  }
  return null
}
