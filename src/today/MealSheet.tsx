/*
  A meal's sheet: its rows, what it adds up to, and three answers.
  Tap a meal tile to open it. (Holding the tile logs "Ate this" straight away.)

  Not logged yet: changes are a draft, kept on the phone (drafts.ts) until he logs it.
  Logged: it shows what he logged, and every change saves straight away.
  Numbers come from mealTotal (meal.ts), the same sum the tile and the day use.

  Calm and quick:
  - Food he has had before gets its number at once (foods.ts); only new food is read.
  - A read shows nothing for its first second, then a spinner. After 8 seconds the row says he can log now.
  - He never waits: the main button logs the rows on screen, and numbers still coming fill in by themselves.
  - Nothing he typed is lost: tapping away keeps an open row's changes and sends the Add item words,
    a removed row can be brought back for 5 seconds, and closing the sheet keeps the draft.
*/
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Sheet } from './Sheet'
import { Art } from './Art'
import { MicIcon } from './sheets'
import { MEAL_COLOR, fmtTime } from './plan'
import type { MealItem } from './log'
import { newId } from './merge'
import { evalDay, type Ctx } from './score'
import { cancelRead, getDraft, putDraft, readRow, useDraft, type Draft, type Editing } from './drafts'
import {
  amountOf, changed, counted, editLine, fmtKcal, inPlace, mealTotal, needsLine, putBack, readMeal, rowName, rowNote, rowState,
  removeRow, restoreRow, setAmount, settle, spinning, withKept, type MealView, type Removed,
} from './meal'
import { PORTIONS, portionLabel } from './amount'
import { lookup, suggest, type Known } from './foods'
import { canRecord, dropVoice, saveVoice, startRecording, type Recording } from '../lib/readFood'

type Rows = Pick<MealView, 'rows' | 'planOff'>

export interface MealActions {
  /** Ate this, Log with changes, Log meal. plain: nothing was changed from the plan. */
  log: (v: Rows, plain: boolean) => void
  skip: () => void
  /** A logged meal changed: saved straight away. */
  save: (v: Rows) => void
  undo: () => void
  /** A plan line crossed out in a draft: its calories, kept (read now, unless read ahead already).
      later: his version is being read first, so this one waits a few seconds. */
  askKcal: (text: string, later?: boolean) => void
  /** Try a read kept in the log again. */
  retry: (pendingId: string) => void
  /** Remember his own numbers (rows), and count the foods he added to this meal (used) */
  learn: (rows: MealItem[], used?: string[]) => void
  /** The logged meal as it is right now */
  current: () => Rows | null
}

/** Whether the phone is online, kept up to date. */
function useOnline(): boolean {
  const [on, setOn] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false)
  useEffect(() => {
    const up = () => setOn(true), down = () => setOn(false)
    window.addEventListener('online', up); window.addEventListener('offline', down)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down) }
  }, [])
  return on
}

/** Whether a text field in the sheet has the keyboard up */
function useKeyboard(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const check = () => window.setTimeout(() => {
      const a = document.activeElement
      setOn(!!a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT') && !!a.closest('.sheet'))
    }, 0)
    document.addEventListener('focusin', check); document.addEventListener('focusout', check)
    return () => { document.removeEventListener('focusin', check); document.removeEventListener('focusout', check) }
  }, [])
  return on
}

/** A text field that wraps onto more lines and grows with the text. Enter finishes it. */
function Grow({ value, onChange, onEnter, className, autoFocus, enterKeyHint, ...aria }: {
  value: string; onChange: (v: string) => void; onEnter: () => void; className: string; autoFocus?: boolean
  enterKeyHint?: 'send' | 'done'; 'aria-label': string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])
  return (
    <textarea ref={ref} className={className} rows={1} value={value} autoFocus={autoFocus} enterKeyHint={enterKeyHint ?? 'done'} {...aria}
      onChange={ev => onChange(ev.target.value.replace(/\n/g, ' '))}
      onKeyDown={ev => { if (ev.key === 'Enter') { ev.preventDefault(); onEnter() } }} />
  )
}

const MAX_TALK = 30
const STEP = 10
const UNDO_MS = 5000

/** A removed row, kept for Undo: where it was in the list, and on screen */
interface Gone extends Removed { pos: number }

export function MealSheet({ ctx, who, dayKey, mealId, startElse, onClose, act }: {
  ctx: Ctx; who: string; dayKey: string; mealId: string; startElse?: boolean; onClose: () => void; act: MealActions
}) {
  const e = evalDay(ctx, dayKey)
  const m = e.plan.meals.find(x => x.id === mealId)
  const l = e.log.meals[mealId]
  const logged = !!l && l.status !== 'skip'
  const draft = useDraft(who, dayKey, mealId)
  const base = m ? readMeal(m, logged ? l : undefined) : { rows: [], planKcal: 0, planOff: false }
  const view: MealView = logged ? base : { rows: draft?.rows ?? base.rows, planKcal: base.planKcal, planOff: !!draft?.planOff }
  const rows = settle({ ...view, rows: withKept(view.rows, ctx.j.itemKcal) })
  const total = mealTotal({ ...view, rows })
  const online = useOnline()
  const keyboard = useKeyboard()

  // Ticks while anything is being read: the spinner after 1 s, "Taking longer" after 8 s
  const [now, setNow] = useState(() => Date.now())
  const reading = rows.some(r => rowState(r) === 'calculating')
  useEffect(() => {
    if (!reading) return
    setNow(Date.now())
    const t = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(t)
  }, [reading])

  /** The rows as they are right now: a tap away may have just changed them, before this render */
  const fresh = (): Rows => {
    if (logged) return act.current() ?? view
    const d = getDraft(who, dayKey, mealId)
    return { rows: d?.rows ?? base.rows, planOff: !!d?.planOff }
  }
  // Always on top of what's stored now
  const setDraft = (patch: Partial<Draft>) => putDraft(who, dayKey, mealId, { ...(getDraft(who, dayKey, mealId) ?? { t: 0 }), ...patch })
  /** Rows and the open row change together, so one save holds both. */
  function commit(next: MealItem[], patch: Partial<Draft> = {}, planOff = fresh().planOff) {
    if (logged) { act.save({ rows: next, planOff }); if (Object.keys(patch).length) setDraft(patch); return }
    const v = { rows: next, planOff }
    setDraft({ ...patch, rows: changed(v) ? next : undefined, planOff: planOff ? true : undefined })
  }
  /** A draft's food is read here; a logged meal's by the queue */
  const startRead = (r: MealItem) => { if (!logged && r.pending) readRow(who, r) }

  // "Something else" from the night question: open straight on it
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    if (startElse && !logged && !draft?.planOff) setDraft({ planOff: true, typing: draft?.typing ?? '' })
    // Food added to the draft that was still being read when the sheet closed: carry on
    if (!logged) for (const r of draft?.rows ?? []) if (r.pending && !r.pending.stuck) readRow(who, r)
  })

  /* Typing a new row, saying it, or changing one */
  const typing = draft?.typing
  const edit = draft?.edit
  const [rec, setRec] = useState<Recording | null>(null)
  const [secs, setSecs] = useState(0)
  const [note, setNote] = useState('')
  // A recording still going when the sheet closes is dropped
  const recRef = useRef<Recording | null>(null)
  recRef.current = rec
  useEffect(() => () => recRef.current?.cancel(), [])
  useEffect(() => {
    if (!rec) return
    const t = window.setInterval(() => setSecs(n => n + 1), 1000)
    return () => window.clearInterval(t)
  }, [rec])
  useEffect(() => { if (rec && secs >= MAX_TALK) void stopTalking() })

  /* Removed, with Undo for 5 seconds */
  const [gone, setGone] = useState<Gone | null>(null)
  const forget = (g: Gone | null) => { if (g?.row.pending?.voice) void dropVoice(g.row.pending.id) }
  useEffect(() => {
    if (!gone) return
    const t = window.setTimeout(() => { forget(gone); setGone(cur => (cur === gone ? null : cur)) }, UNDO_MS)
    return () => window.clearTimeout(t)
  }, [gone])

  // Tapping anywhere else in the sheet keeps what he was doing: an open row is saved, as with the tick,
  // and words in Add item are sent. Closing the sheet keeps both (a swipe down never loses words).
  const live = useRef({ typing, edit, rec, addWords: (_w: string, _o: boolean) => {}, finish: (_id: string, _e: Editing) => {} })
  live.current = { typing, edit, rec, addWords, finish }
  useEffect(() => {
    const away = (ev: MouseEvent) => {
      const t = ev.target as Element | null
      if (!t?.closest?.('.sheet')) return
      const { typing: ty, edit: ed, rec: r, addWords: add, finish: done } = live.current
      if (ty !== undefined && !r && !t.closest('[data-add]')) {
        if (ty.trim()) add(ty.trim(), false)
        else putDraft(who, dayKey, mealId, { ...(getDraft(who, dayKey, mealId) ?? { t: 0 }), typing: undefined })
      }
      if (ed && !t.closest('[data-edit]')) done(ed.id, ed)
    }
    document.addEventListener('click', away, true)
    return () => document.removeEventListener('click', away, true)
  }, [who, dayKey, mealId])

  if (!m) return null

  /* New rows */
  /** A row for his words: the number at once if he has had them before, otherwise read */
  function fromWords(words: string, keep: Partial<MealItem> = {}): MealItem {
    const k = lookup(ctx.j, words)
    return k ? knownRow(words, k, keep) : { id: newId(), ...keep, text: words, pending: { id: newId(), since: Date.now() } }
  }
  function knownRow(words: string, k: Known, keep: Partial<MealItem>): MealItem {
    return {
      id: newId(), ...keep, text: words, kcal: k.kcal,
      ...(k.own ? { own: true as const } : {}), ...(k.unit !== undefined ? { unit: k.unit } : {}),
      ...(k.parts ? { parts: k.parts } : {}), ...(k.cat ? { cat: k.cat } : {}),
    }
  }
  /** Adds food he typed or picked. open: the field stays open, empty, for the next one. */
  function addWords(words: string, open: boolean) {
    const row = fromWords(words)
    setNote('')
    commit([...fresh().rows, row], { typing: open ? '' : undefined, edit: undefined })
    startRead(row)
    act.learn([], [words])
  }
  function send() {
    const words = (typing ?? '').trim()
    if (words) addWords(words, true)
  }
  async function startTalking() {
    setNote('')
    try { setSecs(0); setRec(await startRecording()) }
    catch { setNote("Couldn't use the mic. Type it instead, or allow the mic in Settings.") }
  }
  async function stopTalking() {
    const r = rec
    if (!r) return
    recRef.current = null
    setRec(null)
    try {
      const audio = await r.stop()
      const id = newId()
      await saveVoice(id, audio)
      const row: MealItem = { id: newId(), text: '', pending: { id, since: Date.now(), voice: true } }
      commit([...fresh().rows, row], { typing: '' })
      startRead(row)
    } catch { setNote("Couldn't hear that. Try again, or type it.") }
  }

  /* Rows */
  const strike = (r: MealItem) => {
    const cur = fresh()
    const next = cur.rows.map(x => (x.id === r.id ? { ...x, struck: Date.now() } : x))
    commit(next, { edit: undefined })
    if (!logged && counted({ rows: next, planOff: cur.planOff }).struck.some(x => x.id === r.id)) act.askKcal(r.text)
  }
  /** The plan's line back as it was */
  const unstrike = (lineId: string) => {
    const cur = fresh()
    for (const x of cur.rows) if (x.for === lineId && x.pending) { cancelRead(x.pending.id); if (x.pending.voice) void dropVoice(x.pending.id) }
    commit(putBack(cur.rows, lineId), { edit: undefined })
  }
  /** Removes his row (or his version of a plan line, which leaves the line struck), with Undo for 5 seconds */
  const remove = (r: MealItem) => {
    const out = removeRow(fresh().rows, r.id)
    if (!out.gone) return
    const pos = shown.findIndex(x => x.id === r.id)
    if (r.pending) cancelRead(r.pending.id)
    forget(gone)
    commit(out.rows, { edit: undefined })
    setGone({ ...out.gone, pos })
  }
  const undoRemove = () => {
    if (!gone) return
    commit(restoreRow(fresh().rows, gone))
    startRead(gone.row)
    setGone(null)
  }
  const open = (r: MealItem) => setDraft({ edit: { id: r.id, text: r.text, ...(r.own && r.kcal !== undefined ? { kcal: r.kcal, own: true } : {}) }, typing: undefined })
  const setEdit = (patch: Partial<Editing>) => edit && setDraft({ edit: { ...edit, ...patch } })

  /** A new amount, with no read. A plan line becomes his version, or comes back as it was; the open row follows. */
  function changeAmount(r: MealItem, n: number) {
    const cur = fresh()
    const next = setAmount(cur.rows, r.id, n)
    const lineId = r.plan ? r.id : r.ofLine ? r.for : undefined
    const after = lineId ? (next.find(x => x.for === lineId && x.ofLine) ?? next.find(x => x.id === lineId)) : next.find(x => x.id === r.id)
    // Words he was changing in the open row are kept
    const typed = edit && edit.id === r.id && edit.text.trim() !== r.text.trim() ? edit.text : undefined
    commit(next, { edit: after ? { ...edit, id: after.id, text: typed ?? after.text } : undefined })
    if (!logged && lineId && counted({ rows: next, planOff: cur.planOff }).struck.some(x => x.id === lineId)) {
      act.askKcal(next.find(x => x.id === lineId)!.text)
    }
  }

  /** Done (the tick, or a tap anywhere else): the open row's changes are kept. */
  function finish(id: string, ed: Editing) {
    const cur = fresh()
    const r = cur.rows.find(x => x.id === id)
    if (!r) { setDraft({ edit: undefined }); return }
    const words = ed.text.trim()
    const newWords = !!words && words !== r.text.trim()
    // A plan line (or his amount of one) with new words: his version takes the line's place
    if ((r.plan || r.ofLine) && newWords) {
      const lineId = r.plan ? r.id : r.for!
      const line = cur.rows.find(x => x.id === lineId)
      if (!line) { setDraft({ edit: undefined }); return }
      const { rows: next, version } = editLine(r.ofLine ? putBack(cur.rows, lineId) : cur.rows, lineId, words)
      const mine = version ? fromWords(words, { id: version.id, for: lineId }) : undefined
      const rows2 = mine ? next.map(x => (x.id === mine.id ? mine : x)) : next
      commit(rows2, { edit: undefined })
      if (mine) startRead(mine)
      if (!logged && counted({ rows: rows2, planOff: cur.planOff }).struck.some(x => x.id === lineId)) act.askKcal(line.text, !!mine?.pending)
      return
    }
    // A plan line's number is never his to give: only his own food takes a number
    if (r.plan || r.ofLine) { setDraft({ edit: undefined }); return }
    let next: MealItem
    if (ed.own && ed.kcal !== undefined && (ed.kcal !== r.kcal || !r.own || newWords)) {
      // His own number: a read still under way stops, and its answer is ignored
      if (r.pending) { cancelRead(r.pending.id); if (r.pending.voice) void dropVoice(r.pending.id) }
      const { pending: _p, unit: _u, ...rest } = r
      next = { ...rest, kcal: Math.round(ed.kcal), own: true }
      if (newWords) { next.text = words; delete next.name; delete next.parts }
      act.learn([next])
    } else if (newWords) {
      // New words: their number at once if he has had them before, otherwise read
      if (r.pending) { cancelRead(r.pending.id); if (r.pending.voice) void dropVoice(r.pending.id) }
      next = fromWords(words, { id: r.id, ...(r.for ? { for: r.for } : {}) })
    } else {
      setDraft({ edit: undefined }); return
    }
    commit(cur.rows.map(x => (x.id === r.id ? next : x)), { edit: undefined })
    startRead(next)
  }
  function retry(r: MealItem) {
    const p = r.pending
    if (!p) return
    if (logged) { act.retry(p.id); setDraft({ edit: undefined }); return }
    const again: MealItem = { ...r, pending: { id: p.id, since: Date.now(), ...(p.voice ? { voice: true as const } : {}), ...(p.by ? { by: p.by } : {}) } }
    commit(fresh().rows.map(x => (x.id === r.id ? again : x)), { edit: undefined })
    readRow(who, again)
  }

  const shown = inPlace(rows, view.planOff)
  const listed = shown.filter(r => !r.struck).map(r => r.text)
  const line = l ? `${l.status === 'skip' ? 'Skipped' : 'Logged'} ${fmtTime(l.at % 1440)}` : undefined
  const main = view.planOff ? 'Log meal' : changed(view) ? 'Log with changes' : 'Ate this'
  const hints = typing !== undefined && !rec ? suggest(ctx.j, mealId, typing, listed) : []
  const counts = counted({ ...view, rows })
  // Beside the total, the spinner also waits a second, so a quick number just appears
  const busy = total.calculating > 0 && [...counts.struck, ...counts.added].some(r => spinning(r, now))

  const status = (r: MealItem) => {
    if (r.plan) return null   // plan lines show no number
    const s = rowState(r)
    if (s === 'needs') return <WarnIcon />
    // Offline: no spinner and no mark; the second line says it's waiting for the internet
    if (s === 'calculating') return online && spinning(r, now) ? <span className="mls-spin" role="img" aria-label="Calculating calories" /> : null
    if (r.kcal === undefined) return null
    return <span className="mls-num">{r.own ? '' : '~'}{r.kcal.toLocaleString('en-IN')}</span>
  }

  const renderRow = (r: MealItem) => {
    if (edit?.id === r.id) {
      const mine = !r.plan && !r.ofLine
      const needs = rowState(r) === 'needs'
      const onRemove = mine || r.ofLine ? () => remove(r) : !r.struck ? () => strike(r) : undefined
      return <EditRow key={r.id} r={r} ed={edit} number={mine} needs={needs}
        amount={(r.plan && r.struck) || needs ? undefined : amountOf(r)}
        canRetry={needs && !!r.pending && (!!r.text.trim() || !!r.pending.voice)}
        onAmount={n => changeAmount(r, n)} onChange={setEdit} onDone={() => finish(r.id, edit)} onRemove={onRemove} onRetry={() => retry(r)} />
    }
    const struck = !!r.struck
    const note = rowNote(r, online, now)
    return (
      <div key={r.id} className={`mls-row ${struck ? 'is-struck' : ''}`} data-row>
        <button type="button" className="mls-row__main" onClick={() => open(r)}>
          <b>{!r.plan && <i className="mls-dot" aria-label="Added" />}{rowName(r)}</b>
          {note && <span className={note.tone ? `is-${note.tone}` : undefined}>{note.text}</span>}
        </button>
        {status(r)}
        {r.plan && struck
          ? <button type="button" className="mls-icon" aria-label={`Put ${rowName(r)} back`} onClick={() => unstrike(r.id)}><BackIcon /></button>
          : <button type="button" className="mls-icon" aria-label={r.plan ? `Cross out ${rowName(r)}` : `Remove ${rowName(r)}`} onClick={() => (r.plan ? strike(r) : remove(r))}><CrossIcon /></button>}
      </div>
    )
  }

  const list = shown.map(renderRow)
  if (gone) {
    list.splice(Math.max(0, Math.min(gone.pos, list.length)), 0, (
      <div key={`gone-${gone.row.id}`} className="mls-row mls-row--gone" role="status">
        <span>Removed</span>
        <button type="button" className="mls-undo" onClick={undoRemove}>Undo</button>
      </div>
    ))
  }

  const footer = (
    <>
      {hints.length > 0 && (
        <div className="mls-hints" data-add role="list" aria-label="Suggestions">
          {hints.map(f => (
            <button key={f.words} type="button" role="listitem" className="mls-hint" onClick={() => addWords(f.words, true)}>{f.words}</button>
          ))}
        </div>
      )}
      {!total.empty && (
        <div className="mls-total">
          <p><b>{fmtKcal(total)}</b> cal</p>
          {total.needs > 0
            ? <span><i className="mls-needs" />{needsLine(total.needs)}</span>
            : total.calculating > 0 ? (!online ? <span>Waiting for internet</span> : busy ? <span><i className="mls-spin" />Calculating calories</span> : null) : null}
        </div>
      )}
      {logged ? (
        <>
          <button className="sheet-btn sheet-btn--main" onClick={onClose}>Done</button>
          {!keyboard && <button className="sheet-btn sheet-btn--quiet" onClick={act.undo}>Undo this log</button>}
        </>
      ) : (
        <>
          {/* Never off for a read. Words still in Add item are sent first (by the tap away) */}
          <button className="sheet-btn sheet-btn--main" disabled={view.planOff && counts.added.length === 0 && !typing?.trim()}
            onClick={() => { const v = fresh(); act.log(v, !changed(v)) }}>{main}</button>
          {!keyboard && (
            <div className="mls-pair">
              {!view.planOff && <button className="sheet-btn sheet-btn--second" onClick={() => setDraft({ planOff: true, typing: typing ?? '', edit: undefined })}>Something else</button>}
              <button className="sheet-btn sheet-btn--second" onClick={act.skip}>Skipped it</button>
            </div>
          )}
        </>
      )}
    </>
  )

  return (
    <Sheet onClose={onClose} label={m.name} footer={footer}>
      <div className="mls-head">
        <span className="mls-head__icon"><Art name={m.icon} color={MEAL_COLOR[m.icon]} size={26} /></span>
        <div>
          <h2 className="mls-head__title">{m.name}</h2>
          {line && <p className="mls-head__line">{line}</p>}
        </div>
      </div>

      <div className="mls-list">
        {list}
        {typing !== undefined ? (
          <div className="mls-add" data-add>
            {rec ? (
              <div className="mls-add__listen" aria-live="polite"><i className="mls-rec" /><b>Listening</b><span>0:{String(secs).padStart(2, '0')}</span></div>
            ) : (
              <Grow className="mls-add__text" value={typing} autoFocus enterKeyHint="send" aria-label="Add item"
                onChange={v => setDraft({ typing: v })} onEnter={send} />
            )}
            {canRecord() && (
              <button type="button" className={`mls-icon ${rec ? 'is-on' : ''}`} aria-label={rec ? 'Stop' : 'Say it'}
                onClick={() => (rec ? void stopTalking() : void startTalking())}>{rec ? <i className="mls-stop" /> : <MicIcon />}</button>
            )}
            {!rec && <button type="button" className="mls-send" aria-label="Add" disabled={!typing.trim()} onClick={send}><SendIcon /></button>}
          </div>
        ) : (
          <button type="button" className="mls-row mls-row--action" onClick={() => setDraft({ typing: '', edit: undefined })}><PlusIcon />Add item</button>
        )}
        {view.planOff && (
          <button type="button" className="mls-row mls-row--action mls-row--quiet" onClick={() => commit(fresh().rows, {}, false)}><BackIcon />Put the plan back</button>
        )}
      </div>
      {note && <p className="mls-note">{note}</p>}
    </Sheet>
  )
}

/** A row opened in place: the words, the breakdown, the amount, the number with − and +, delete and done. No labels.
    A row that needs calories: the words, an empty number with the keyboard up, Try again, delete and done. */
function EditRow({ r, ed, number, needs, amount, canRetry, onAmount, onChange, onDone, onRemove, onRetry }: {
  r: MealItem; ed: Editing; number: boolean; needs: boolean; amount?: { count: number } | { portion: number }; canRetry: boolean
  onAmount: (n: number) => void; onChange: (p: Partial<Editing>) => void; onDone: () => void; onRemove?: () => void; onRetry: () => void
}) {
  const value = ed.own ? ed.kcal : r.kcal
  const step = (d: number) => onChange({ kcal: Math.max(0, Math.min(5000, (value ?? 0) + d)), own: true })
  // The breakdown's numbers show only while they add up to the row's
  const parts = r.parts && r.parts.length > 1 ? r.parts : undefined
  const sums = !!parts && parts.reduce((s, p) => s + p.kcal, 0) === r.kcal
  return (
    <div className="mls-edit" data-edit>
      <Grow className="mls-edit__text" value={ed.text} aria-label="What you had" onChange={v => onChange({ text: v })} onEnter={onDone} />
      {parts && (
        <ul className="mls-parts" aria-label="What's in it">
          {parts.map((p, k) => <li key={k}><span>{p.name}</span>{sums && <span>{p.kcal.toLocaleString('en-IN')}</span>}</li>)}
        </ul>
      )}
      {amount && ('count' in amount ? (
        <div className="mls-count">
          <button type="button" aria-label="One less" disabled={amount.count <= 1} onClick={() => onAmount(amount.count - 1)}>−</button>
          <b aria-live="polite">{amount.count}</b>
          <button type="button" aria-label="One more" onClick={() => onAmount(amount.count + 1)}>+</button>
        </div>
      ) : (
        <div className="mls-portions" role="group" aria-label="Portion">
          {PORTIONS.map(x => (
            <button key={x} type="button" aria-pressed={amount.portion === x} onClick={() => onAmount(x)}>{portionLabel(x)}</button>
          ))}
        </div>
      ))}
      <div className="mls-edit__bar">
        {onRemove && <button type="button" className="mls-key" aria-label="Delete" onClick={onRemove}><TrashIcon /></button>}
        {number ? <div className="mls-stepper">
          <button type="button" aria-label={`Less, by ${STEP}`} onClick={() => step(-STEP)}>−</button>
          <label>
            {value !== undefined && !ed.own && <span aria-hidden="true">~</span>}
            {/* A row that needs calories opens on its number, with the keyboard up */}
            <input inputMode="numeric" size={4} autoFocus={needs} value={value === undefined ? '' : String(value)} aria-label="Calories"
              onChange={ev => { const d = ev.target.value.replace(/\D/g, ''); onChange(d ? { kcal: Math.min(5000, Number(d)), own: true } : { kcal: undefined, own: undefined }) }} />
            <small>cal</small>
          </label>
          <button type="button" aria-label={`More, by ${STEP}`} onClick={() => step(STEP)}>+</button>
        </div> : <span className="mls-edit__gap" />}
        <button type="button" className="mls-key mls-key--done" aria-label="Done" onClick={onDone}><TickIcon /></button>
      </div>
      {canRetry && <button type="button" className="mls-try" onClick={onRetry}>Try again</button>}
    </div>
  )
}

/* Small line icons, drawn in the text colour */
const svg = (d: React.ReactNode, size = 18) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
)
const CrossIcon = () => svg(<path d="M7 7l10 10M17 7 7 17" />, 16)
const BackIcon = () => svg(<><path d="M5 12a7 7 0 1 0 2.05-4.95" /><path d="M5 4v4h4" /></>, 16)
const PlusIcon = () => svg(<path d="M12 5v14M5 12h14" />)
const TickIcon = () => svg(<path d="M5 12.5l4.5 4.5L19 7.5" />)
const TrashIcon = () => svg(<><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3" /></>)
const SendIcon = () => svg(<path d="M12 19V5M6 11l6-6 6 6" />, 20)
const WarnIcon = () => (
  <span className="mls-warn" role="img" aria-label="Needs calories">{svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5v.01" /></>, 20)}</span>
)
