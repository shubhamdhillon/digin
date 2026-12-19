/* Sends what he ate, typed or spoken, to /api/read-food and returns the estimate.
   Nothing here ever makes him wait long or lose what he said: a slow or failed
   check is handed to the queue (see Home), which finishes it in the background. */
import type { FoodCat } from '../today/log'

export interface FoodItem { name: string; kcal: number; protein: number }
export interface FoodRead {
  notFood: boolean
  heard?: string
  name?: string
  cat: FoodCat
  items: FoodItem[]
  kcal: number
  protein: number
  lighter?: string
}
export type FoodInput = { text: string } | { audio: { data: string; mimeType: string } }

/** 'rejected': the server said 400 or 402. Sending the same thing again won't help, so it is never retried.
    'empty': an "ok" answer with no foods in it. Tried again like any other failure. */
export type FailKind = 'offline' | 'network' | 'timeout' | 'busy' | 'too-long' | 'rejected' | 'failed' | 'empty'

/** Which reader made a number, saved with every number it makes (KcalFrom in today/log.ts).
    Change it whenever api/read-food.ts changes how it reads (prompt, models), so old numbers can be refreshed. */
export const READER_VERSION = 'read-food/2026-12-16'
export class ReadFoodError extends Error {
  kind: FailKind
  constructor(kind: FailKind) { super(kind); this.kind = kind }
  /** Worth trying again later without asking him anything */
  get later() { return this.kind !== 'too-long' && this.kind !== 'rejected' }
}

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false

async function once(input: FoodInput, ms: number): Promise<FoodRead> {
  if (offline()) throw new ReadFoodError('offline')
  const ctrl = new AbortController()
  const timer = window.setTimeout(() => ctrl.abort(), ms)
  let res: Response
  try {
    res = await fetch('/api/read-food', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input), signal: ctrl.signal })
  } catch {
    throw new ReadFoodError(ctrl.signal.aborted ? 'timeout' : offline() ? 'offline' : 'network')
  } finally {
    window.clearTimeout(timer)
  }
  if (!res.ok) {
    const { error } = await res.json().catch(() => ({ error: '' }))
    throw new ReadFoodError(error === 'too-long' ? 'too-long' : res.status === 400 || res.status === 402 ? 'rejected' : error === 'busy' ? 'busy' : 'failed')
  }
  return res.json()
}

/** How long the phone waits for one read: longer than the server can ever take (maxDuration 40 s in
    vercel.json, two model tries of 15 s each inside it), plus a margin. A slow answer always arrives.
    Screens that won't keep him watching a spinner that long hand the read on instead (handOff below). */
export const READ_WAIT_MS = 45_000

/** One check, one request. Trying again is the queue's job (useFoodQueue), so every attempt is counted. */
export const readFood = (input: FoodInput, ms = READ_WAIT_MS): Promise<FoodRead> => once(input, ms)

/** An answer the phone can use, or null when there is truly nothing in it.
    The server marks an answer "not food" when the AI leaves out its short name, even though
    it listed the foods with their calories (clean() in api/read-food.ts). Those foods are used:
    an "ok" answer with items is never turned into "needs calories". Zero calories (water, black tea) is an answer too. */
export function usableRead(r: FoodRead): FoodRead | null {
  const items = (r.items ?? []).filter(i => i.name && Number.isFinite(i.kcal))
  if (!items.length) return null
  const kcal = items.reduce((s, i) => s + Math.round(i.kcal), 0)
  return { ...r, notFood: false, items, kcal, name: r.name ?? items.map(i => i.name).slice(0, 2).join(', ') }
}

/* ---------- Checks still running after the sheet closed ---------- */

const inflight = new Map<string, Promise<FoodRead>>()
/** The sheet stopped waiting, but the check carries on. The queue picks it up by id. */
export function handOff(id: string, p: Promise<FoodRead>): void {
  inflight.set(id, p)
  p.catch(() => { /* the queue reads the failure */ }).finally(() => window.setTimeout(() => inflight.delete(id), 60_000))
}
export const takeInflight = (id: string) => { const p = inflight.get(id); inflight.delete(id); return p }
export const hasInflight = (id: string) => inflight.has(id)

/* ---------- Recordings waiting to be read (kept on the phone) ---------- */

function voiceDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('digin-voice', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('notes')
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
}
/** Signing out: recordings still waiting are his, and leave the phone with him */
export async function forgetVoice(): Promise<void> {
  try { await voiceTx('readwrite', s => s.clear()) } catch { /* nothing kept */ }
}
async function voiceTx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await voiceDb()
  return new Promise((resolve, reject) => {
    const req = run(db.transaction('notes', mode).objectStore('notes'))
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
export const saveVoice = (id: string, audio: { data: string; mimeType: string }) => voiceTx('readwrite', s => s.put(audio, id)).then(() => undefined)
export const loadVoice = (id: string) => voiceTx<{ data: string; mimeType: string } | undefined>('readonly', s => s.get(id)).catch(() => undefined)
export const dropVoice = (id: string) => voiceTx('readwrite', s => s.delete(id)).then(() => undefined, () => undefined)

/* ---------- Voice ----------
   Records with the phone's own recorder, then turns it into a small 16 kHz WAV
   so every phone sends the same thing, whatever it records in. */

export const canRecord = () =>
  typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

export interface Recording { stop: () => Promise<{ data: string; mimeType: string }>; cancel: () => void }

export async function startRecording(): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
  const rec = new MediaRecorder(stream)
  const chunks: Blob[] = []
  rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
  rec.start()
  const release = () => stream.getTracks().forEach(t => t.stop())
  return {
    cancel: () => { try { rec.stop() } catch { /* already stopped */ } release() },
    stop: () => new Promise((resolve, reject) => {
      rec.onstop = async () => {
        release()
        try { resolve(await toWav(new Blob(chunks, { type: rec.mimeType }))) } catch (e) { reject(e) }
      }
      rec.stop()
    }),
  }
}

async function toWav(blob: Blob): Promise<{ data: string; mimeType: string }> {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  const ctx = new AC()
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer())
  void ctx.close()
  const rate = 16000
  const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * rate), rate)
  const src = off.createBufferSource()
  src.buffer = decoded
  src.connect(off.destination)
  src.start()
  const mono = (await off.startRendering()).getChannelData(0)

  const buf = new ArrayBuffer(44 + mono.length * 2)
  const v = new DataView(buf)
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) }
  w(0, 'RIFF'); v.setUint32(4, 36 + mono.length * 2, true); w(8, 'WAVE')
  w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  w(36, 'data'); v.setUint32(40, mono.length * 2, true)
  for (let i = 0; i < mono.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, mono[i])) * 0x7fff, true)

  const bytes = new Uint8Array(buf)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { data: btoa(bin), mimeType: 'audio/wav' }
}
