/*
  A meal's sheet: its rows, what it adds up to, and three answers.
  Tap a meal tile to open it. (Holding the tile logs "Ate this" straight away.)

  Not logged yet: changes are a draft, kept on the phone (drafts.ts) until he logs it.
  Logged: it shows what he logged, and every change saves straight away.
  Numbers come from mealTotal (meal.ts), the same sum the tile and the day use.
*/
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Sheet } from './Sheet'
import { Art } from './Art'
import { MicIcon } from './sheets'
import { MEAL_COLOR, fmtTime } from './plan'
import type { MealItem } from './log'
import { newId } from './merge'
import { evalDay, type Ctx } from './score'
import { getDraft, putDraft, readRow, useDraft, type Draft, type Editing } from './drafts'
import {
  bareRow, changed, counted, editLine, fmtKcal, inPlace, mealTotal, needsLine, putBack, readMeal, rowName, rowNote, rowState, withKept, type MealView,
} from './meal'
import { canRecord, dropVoice, saveVoice, startRecording, type Recording } from '../lib/readFood'

export interface MealActions {
  /** Ate this, Log with changes, Log meal. plain: nothing was changed from the plan. */
  log: (v: Pick<MealView, 'rows' | 'planOff'>, plain: boolean) => void
  skip: () => void
  /** A logged meal changed: saved straight away. */
  save: (v: Pick<MealView, 'rows' | 'planOff'>) => void
  undo: () => void
  /** A plan line crossed out in a draft: read its calories once, and keep them.
      later: he changed its words, so his version is read first and this one a few seconds after. */
  askKcal: (text: string, later?: boolean) => void
  /** Try a read kept in the log again. */
  retry: (pendingId: string) => void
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

const bare = bareRow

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
  const rows = withKept(view.rows, ctx.j.itemKcal)
  const total = mealTotal({ ...view, rows })
  const use = counted({ ...view, rows })
  const countedStruck = new Set(use.struck.map(r => r.id))
  const online = useOnline()

  // Always on top of what's stored now: a tap away may have just closed the open row
  const setDraft = (patch: Partial<Draft>) => putDraft(who, dayKey, mealId, { ...(getDraft(who, dayKey, mealId) ?? { t: 0 }), ...patch })
  const setRows = (next: MealItem[], planOff = view.planOff) => {
    if (logged) { act.save({ rows: next, planOff }); return }
    const v = { rows: next, planOff }
    setDraft({ rows: changed(v) ? next : undefined, planOff: planOff ? true : undefined })
  }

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
  const addBox = useRef<HTMLDivElement>(null)
  const editBox = useRef<HTMLDivElement>(null)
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

  // Tapping anywhere else in the sheet cancels the open row. Closing the sheet keeps it (swipe down never loses words).
  const live = useRef({ typing, edit, rec })
  live.current = { typing, edit, rec }
  useEffect(() => {
    const away = (ev: MouseEvent) => {
      const t = ev.target as Element | null
      if (!t?.closest?.('.sheet')) return
      const { typing: ty, edit: ed, rec: r } = live.current
      if (ty !== undefined && !addBox.current?.contains(t)) {
        r?.cancel(); setRec(null)
        putDraft(who, dayKey, mealId, { ...(getDraft(who, dayKey, mealId) ?? { t: 0 }), typing: undefined })
      }
      if (ed && !editBox.current?.contains(t) && !t.closest('[data-row]')) {
        putDraft(who, dayKey, mealId, { ...(getDraft(who, dayKey, mealId) ?? { t: 0 }), edit: undefined })
      }
    }
    document.addEventListener('click', away, true)
    return () => document.removeEventListener('click', away, true)
  }, [who, dayKey, mealId])

  if (!m) return null

  function addRow(row: MealItem) {
    setDraftAndRows([...view.rows, row], { typing: undefined })
    if (!logged) readRow(who, row)
  }
  /** Rows and the open row change together, so one save holds both. */
  function setDraftAndRows(next: MealItem[], patch: Partial<Draft>) {
    if (logged) { act.save({ rows: next, planOff: view.planOff }); setDraft(patch); return }
    const v = { rows: next, planOff: view.planOff }
    setDraft({ ...patch, rows: changed(v) ? next : undefined })
  }

  function send() {
    const words = (typing ?? '').trim()
    if (!words) return
    setNote('')
    addRow({ id: newId(), text: words, pending: { id: newId(), since: Date.now() } })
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
      addRow({ id: newId(), text: '', pending: { id, since: Date.now(), voice: true } })
    } catch { setNote("Couldn't hear that. Try again, or type it.") }
  }

  /* Rows */
  const strike = (r: MealItem) => {
    const next = view.rows.map(x => (x.id === r.id ? { ...bare(x), struck: Date.now() } : x))
    setRows(next)
    if (!logged && counted({ rows: next, planOff: view.planOff }).struck.some(x => x.id === r.id)) act.askKcal(r.text)
  }
  /** The plan's line back: struck or changed, it returns as written, and his versions of it go. */
  const unstrike = (r: MealItem) => {
    for (const x of view.rows) if (x.for === r.id && x.pending?.voice) void dropVoice(x.pending.id)
    setDraftAndRows(putBack(view.rows, r.id), { edit: undefined })
  }
  /** Removes his row. A version of a plan line goes, and the line stays struck. */
  const remove = (r: MealItem) => {
    if (r.pending?.voice) void dropVoice(r.pending.id)
    setDraftAndRows(view.rows.filter(x => x.id !== r.id), { edit: undefined })
  }
  const open = (r: MealItem) => setDraft({ edit: { id: r.id, text: r.text, ...(r.own && r.kcal !== undefined ? { kcal: r.kcal, own: true } : {}) }, typing: undefined })
  const setEdit = (patch: Partial<Editing>) => edit && setDraft({ edit: { ...edit, ...patch } })

  function finish(r: MealItem, ed: Editing) {
    const words = ed.text.trim()
    // A plan line with new words: struck, and his version takes its place (read for calories)
    if (r.plan && words && words !== r.text.trim()) {
      const { rows: next, version } = editLine(view.rows, r.id, words)
      setDraftAndRows(next, { edit: undefined })
      if (!logged && version) {
        readRow(who, version)
        if (counted({ rows: next, planOff: view.planOff }).struck.some(x => x.id === r.id)) act.askKcal(r.text, true)
      }
      return
    }
    let next: MealItem
    // A plan line's number is never his to give: only his own food takes a number
    if (!r.plan && ed.own && ed.kcal !== undefined) {
      if (r.pending?.voice) void dropVoice(r.pending.id)
      const renamed = words && words !== r.text
      next = { ...bare(r), ...(renamed ? { text: words, name: undefined } : {}), kcal: Math.round(ed.kcal), own: true }
    } else if (!r.plan && words && words !== r.text) {
      // New words: read the calories again
      next = { ...bare(r), text: words, name: undefined, pending: { id: newId(), since: Date.now() } }
    } else {
      setDraft({ edit: undefined }); return
    }
    const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as unknown as MealItem
    setDraftAndRows(view.rows.map(x => (x.id === r.id ? clean : x)), { edit: undefined })
    if (!logged && clean.pending) readRow(who, clean)
  }
  function retry(r: MealItem) {
    const p = r.pending
    if (!p) return
    // His own added food in a draft is read here; anything in the log (or a plan line's kept number) by the queue
    const inDraft = !logged && !r.plan && view.rows.some(x => x.id === r.id && x.pending?.id === p.id)
    if (inDraft) {
      const fresh = { ...r, pending: { id: p.id, since: Date.now(), ...(p.voice ? { voice: true } : {}) } }
      setDraftAndRows(view.rows.map(x => (x.id === r.id ? fresh : x)), { edit: undefined })
      readRow(who, fresh)
    } else {
      act.retry(p.id)
      setDraft({ edit: undefined })
    }
  }

  // A plan line replaced by his version is hidden, unless its own number still needs him
  // A plan line he changed stays hidden behind his version, whatever its read is doing
  const shown = inPlace(rows, view.planOff)
  const line = l ? `${l.status === 'skip' ? 'Skipped' : 'Logged'} ${fmtTime(l.at % 1440)}` : undefined
  const main = view.planOff ? 'Log meal' : changed(view) ? 'Log with changes' : 'Ate this'

  const status = (r: MealItem) => {
    if (r.plan && !countedStruck.has(r.id)) return null
    const s = rowState(r)
    // Offline: no spinner and no mark; the second line says it's waiting for the internet
    if (s === 'calculating') return online ? <span className="mls-spin" role="img" aria-label="Calculating calories" /> : null
    if (s === 'needs') return <WarnIcon />
    if (r.plan) return null
    return <span className="mls-num">{r.own ? '' : '~'}{r.kcal!.toLocaleString('en-IN')}</span>
  }

  const renderRow = (r: MealItem) => {
    if (edit?.id === r.id) {
      // A plan line opens with its words only: its number is never his to give
      const number = !r.plan
      const onRemove = !r.plan ? () => remove(r) : !r.struck ? () => { strike(r); setDraft({ edit: undefined }) } : undefined
      return <EditRow key={r.id} r={r} ed={edit} boxRef={editBox} number={number} canRetry={number && !!r.pending?.stuck && (!!r.text.trim() || !!r.pending.voice)}
        onChange={setEdit} onDone={() => finish(r, edit)} onRemove={onRemove} onRetry={() => retry(r)} />
    }
    const struck = !!r.struck
    const note = rowNote(r, online)
    const line = r.for ? view.rows.find(x => x.id === r.for) : undefined
    return (
      <div key={r.id} className={`mls-row ${struck ? 'is-struck' : ''}`} data-row>
        <button type="button" className="mls-row__main" onClick={() => open(r)}>
          <b>{!r.plan && <i className="mls-dot" aria-label="Added" />}{rowName(r)}</b>
          {note && <span className={note.tone ? `is-${note.tone}` : undefined}>{note.text}</span>}
        </button>
        {status(r)}
        {line && !view.planOff
          ? <button type="button" className="mls-icon" aria-label={`Put ${rowName(line)} back`} onClick={() => unstrike(line)}><BackIcon /></button>
          : r.plan && struck
          ? <button type="button" className="mls-icon" aria-label={`Put ${rowName(r)} back`} onClick={() => unstrike(r)}><BackIcon /></button>
          : <button type="button" className="mls-icon" aria-label={r.plan ? `Cross out ${rowName(r)}` : `Remove ${rowName(r)}`} onClick={() => (r.plan ? strike(r) : remove(r))}><CrossIcon /></button>}
      </div>
    )
  }

  return (
    <Sheet onClose={onClose} label={m.name}>
      <div className="mls-head">
        <span className="mls-head__icon"><Art name={m.icon} color={MEAL_COLOR[m.icon]} size={26} /></span>
        <div>
          <h2 className="mls-head__title">{m.name}</h2>
          {line && <p className="mls-head__line">{line}</p>}
        </div>
      </div>

      <div className="mls-list">
        {shown.map(renderRow)}
        {typing !== undefined ? (
          <div className="mls-add" ref={addBox}>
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
          <button type="button" className="mls-row mls-row--action mls-row--quiet" onClick={() => setRows(view.rows, false)}><BackIcon />Put the plan back</button>
        )}
      </div>
      {note && <p className="mls-note">{note}</p>}

      {!total.empty && (
        <div className="mls-total">
          <p><b>{fmtKcal(total)}</b> cal</p>
          {total.needs > 0
            ? <span><i className="mls-needs" />{needsLine(total.needs)}</span>
            : total.calculating > 0 ? (online ? <span><i className="mls-spin" />Calculating calories</span> : <span>Waiting for internet</span>) : null}
        </div>
      )}

      {logged ? (
        <>
          <button className="sheet-btn sheet-btn--main" onClick={onClose}>Done</button>
          <button className="sheet-btn sheet-btn--quiet" onClick={act.undo}>Undo this log</button>
        </>
      ) : (
        <>
          <button className="sheet-btn sheet-btn--main" disabled={view.planOff && use.added.length === 0}
            onClick={() => act.log({ rows: view.rows, planOff: view.planOff }, !changed(view))}>{main}</button>
          <div className="mls-pair">
            {!view.planOff && <button className="sheet-btn sheet-btn--second" onClick={() => setDraft({ planOff: true, typing: typing ?? '', edit: undefined })}>Something else</button>}
            <button className="sheet-btn sheet-btn--second" onClick={act.skip}>Skipped it</button>
          </div>
        </>
      )}
    </Sheet>
  )
}

/** A row opened in place: the words, the number with − and +, delete and done. No labels. */
function EditRow({ r, ed, boxRef, number, canRetry, onChange, onDone, onRemove, onRetry }: {
  r: MealItem; ed: Editing; boxRef: React.RefObject<HTMLDivElement | null>; number: boolean; canRetry: boolean
  onChange: (p: Partial<Editing>) => void; onDone: () => void; onRemove?: () => void; onRetry: () => void
}) {
  const value = ed.own ? ed.kcal : r.kcal
  const step = (d: number) => onChange({ kcal: Math.max(0, Math.min(5000, (value ?? 0) + d)), own: true })
  return (
    <div className="mls-edit" ref={boxRef}>
      <Grow className="mls-edit__text" value={ed.text} aria-label="What you had" onChange={v => onChange({ text: v })} onEnter={onDone} />
      <div className="mls-edit__bar">
        {onRemove && <button type="button" className="mls-key" aria-label="Delete" onClick={onRemove}><TrashIcon /></button>}
        {number ? <div className="mls-stepper">
          <button type="button" aria-label={`Less, by ${STEP}`} onClick={() => step(-STEP)}>−</button>
          <label>
            {value !== undefined && !ed.own && <span aria-hidden="true">~</span>}
            {/* A row that needs calories opens on its number, with the keyboard up */}
            <input inputMode="numeric" size={4} autoFocus={!!r.pending?.stuck} value={value === undefined ? '' : String(value)} aria-label="Calories"
              onChange={ev => { const d = ev.target.value.replace(/\D/g, ''); onChange(d ? { kcal: Math.min(5000, Number(d)), own: true } : { kcal: undefined, own: undefined }) }} />
            <small>cal</small>
          </label>
          <button type="button" aria-label={`More, by ${STEP}`} onClick={() => step(STEP)}>+</button>
        </div> : <span className="mls-edit__gap" />}
        {canRetry && <button type="button" className="mls-key" aria-label="Try again" onClick={onRetry}><BackIcon /></button>}
        <button type="button" className="mls-key mls-key--done" aria-label="Done" onClick={onDone}><TickIcon /></button>
      </div>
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
