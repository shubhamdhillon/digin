/*
  A meal's sheet: its rows, one main button with the total in it, and "Skipped it".
  Tap a meal tile to open it. (Holding the tile logs "Ate this" straight away.)

  Not logged yet: changes are a draft, kept on the phone (drafts.ts) until he logs it.
  Logged: it shows what he logged, and every change saves straight away.
  Numbers come from mealTotal (meal.ts), the same sum the tile and the day use.

  One field for everything: tap a row to change its words, or Add item to add food. The field sits on
  top of the keyboard, like a chat app, and the sheet fills just the part of the screen above it
  (lib/viewport.ts). What the words do is in edit.ts: his own number ("210 cal"), a new count,
  remembered food, or a read. While the field is open, the first tap anywhere else saves and closes
  it, and never closes the sheet.

  Calm and quick: a read shows nothing for its first second, then a spinner; he never waits to log;
  a removed row can be brought back for 5 seconds; closing the sheet keeps the draft.
*/
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Sheet } from './Sheet'
import { Art } from './Art'
import { MEAL_COLOR, fmtTime } from './plan'
import type { MealItem } from './log'
import { evalDay, type Ctx } from './score'
import { cancelRead, getDraft, putDraft, readRow, useDraft, type Draft } from './drafts'
import {
  changed, counted, fmtKcal, inPlace, itemKey, mainLabel, mealTotal, needsHint, nothingToLog, putBack, readMeal, removeRow, restoreRow,
  totalBusy, waitsOnLine,
  rowName, rowNote, rowState, settle, spinning, struckAll, withKept, type MealView, type Removed,
} from './meal'
import { addFood, changeWords, type Change } from './edit'
import { suggest } from './foods'
import { useVisibleArea } from '../lib/viewport'

type Rows = Pick<MealView, 'rows' | 'planOff'>

export interface MealActions {
  /** Ate this, Log with changes. plain: nothing was changed from the plan. */
  log: (v: Rows, plain: boolean) => void
  skip: () => void
  /** A logged meal changed: saved straight away. */
  save: (v: Rows) => void
  undo: () => void
  /** A plan line's calories, kept: read now, unless known or on their way. */
  askKcal: (text: string) => void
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

/** The one text field: wraps and grows, opens with the cursor at the end. Enter finishes it. */
function Grow({ value, onChange, onEnter, placeholder, label }: {
  value: string; onChange: (v: string) => void; onEnter: () => void; placeholder?: string; label: string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])
  // Focused in the same tap that opened it, so iPhone brings up the keyboard
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus({ preventScroll: true })
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])
  return (
    <textarea ref={ref} className="mls-bar__text" rows={1} value={value} placeholder={placeholder} aria-label={label}
      enterKeyHint={placeholder ? 'send' : 'done'} autoCapitalize="sentences"
      onChange={ev => onChange(ev.target.value.replace(/\n/g, ' '))}
      onKeyDown={ev => { if (ev.key === 'Enter') { ev.preventDefault(); onEnter() } }} />
  )
}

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
  // "Something else" (old drafts and logs) shows as every plan line crossed out
  const shape = struckAll(logged ? base : { rows: draft?.rows ?? base.rows, planOff: !!draft?.planOff })
  const view: MealView = { ...shape, planKcal: base.planKcal }
  // Ticks while anything is being read: the spinner after 1 s, a line's share at 8 s, "Taking longer" after 8 s
  const [now, setNow] = useState(() => Date.now())
  const kept: MealView = { ...view, rows: withKept(view.rows, ctx.j.itemKcal) }
  const reading = kept.rows.some(r => rowState(r) === 'calculating')
  useEffect(() => {
    if (!reading) return
    setNow(Date.now())
    const t = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(t)
  }, [reading])
  const rows = settle(kept, now)
  const total = mealTotal(kept, now)
  // The header's "Calculating" waits the same first second as the rows' spinners
  const busy = total.calculating > 0 && totalBusy(kept, now)
  const online = useOnline()

  /* The field: Add item (typing) or a row (edit) */
  const typing = draft?.typing
  const edit = draft?.edit
  const barOpen = typing !== undefined || !!edit
  const area = useVisibleArea(barOpen)


  /** The rows as they are right now: a tap may have just changed them, before this render */
  const fresh = (): Rows => {
    if (logged) return struckAll(act.current() ?? view)
    const d = getDraft(who, dayKey, mealId)
    return struckAll({ rows: d?.rows ?? base.rows, planOff: !!d?.planOff })
  }
  // Always on top of what's stored now
  const setDraft = (patch: Partial<Draft>) => putDraft(who, dayKey, mealId, { ...(getDraft(who, dayKey, mealId) ?? { t: 0 }), ...patch })
  /** Rows and the field change together, so one save holds both. */
  function commit(next: MealItem[], patch: Partial<Draft> = {}) {
    if (logged) { act.save({ rows: next, planOff: false }); if (Object.keys(patch).length) setDraft(patch); return }
    setDraft({ ...patch, rows: changed({ rows: next, planOff: false }) ? next : undefined, planOff: undefined })
  }
  /** A draft's food is read here; a logged meal's by the queue */
  const startRead = (r: MealItem) => { if (!logged && r.pending) readRow(who, r) }

  /* Removed, with Undo for 5 seconds */
  const [gone, setGone] = useState<Gone | null>(null)
  useEffect(() => {
    if (!gone) return
    const t = window.setTimeout(() => setGone(cur => (cur === gone ? null : cur)), UNDO_MS)
    return () => window.clearTimeout(t)
  }, [gone])

  /** Saves what the words did: rows, reads to start or stop, the line's number, his own number, Undo */
  function apply(c: Change, patch: Partial<Draft> = {}, pos = -1) {
    for (const id of c.cancel ?? []) cancelRead(id)
    commit(c.rows, patch)
    if (c.read) startRead(c.read)
    if (c.line && !logged && counted({ rows: c.rows, planOff: false }).struck.some(x => x.text === c.line!.text)) act.askKcal(c.line.text)
    if (c.learn) act.learn([c.learn])
    if (c.gone) setGone({ ...c.gone, pos })
  }
  const posOf = (id: string) => shown.findIndex(x => x.id === id)

  /** Adds what he typed. open: the field stays open and empty for the next food. */
  function add(words: string, open: boolean) {
    const c = addFood(ctx.j, fresh().rows, words)
    apply(c, { typing: open ? '' : undefined, edit: undefined })
    const row = c.rows[c.rows.length - 1]
    if (row.text) act.learn([], [row.text])
  }
  /** The field closes: a row keeps its new words (empty words are the cross); Add item sends its words */
  function closeBar() {
    const d = getDraft(who, dayKey, mealId)
    if (d?.edit) {
      const id = d.edit.id
      apply(changeWords(ctx.j, fresh().rows, id, d.edit.text), { edit: undefined, typing: undefined }, posOf(id))
    } else if (d?.typing !== undefined) {
      if (d.typing.trim()) add(d.typing.trim(), false)
      else setDraft({ typing: undefined })
    }
    ;(document.activeElement as HTMLElement | null)?.blur?.()
  }

  // While the field is open, the first tap anywhere outside it (the list, the dimmed background)
  // saves and closes the field only. It never opens another row or closes the sheet.
  const close = useRef(closeBar)
  close.current = closeBar
  useEffect(() => {
    if (!barOpen) return
    const away = (ev: Event) => {
      const t = ev.target as Element | null
      if (t?.closest?.('[data-bar]')) return
      ev.preventDefault(); ev.stopPropagation()
      close.current()
    }
    document.addEventListener('click', away, true)
    return () => document.removeEventListener('click', away, true)
  }, [barOpen])

  // "Something else" from the night question: every plan line crossed out, and Add item open
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    if (startElse && !logged) {
      const v = struckAll({ rows: fresh().rows, planOff: true })
      for (const r of v.rows) if (r.plan && r.struck) act.askKcal(r.text)
      commit(v.rows, { typing: draft?.typing ?? '', edit: undefined })
    }
    // Food added to the draft that was still being read when the sheet closed: carry on
    if (!logged) for (const r of draft?.rows ?? []) if (r.pending && !r.pending.stuck) readRow(who, r)
  })

  // The row being changed stays in view as the keyboard comes up
  useEffect(() => {
    if (!edit) return
    document.querySelector(`[data-row="${CSS.escape(edit.id)}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [edit?.id, area?.height])   // eslint-disable-line react-hooks/exhaustive-deps -- scroll only when these change

  if (!m) return null

  /* Rows */
  const strike = (r: MealItem) => {
    const next = fresh().rows.map(x => (x.id === r.id ? { ...x, struck: Date.now() } : x))
    apply({ rows: next, line: { text: r.text } })
  }
  const unstrike = (lineId: string) => {
    const cur = fresh()
    const cancel = cur.rows.flatMap(x => (x.for === lineId && x.pending ? [x.pending.id] : []))
    apply({ rows: putBack(cur.rows, lineId), cancel })
  }
  const remove = (r: MealItem) => {
    const out = removeRow(fresh().rows, r.id)
    apply({ rows: out.rows, ...(out.gone ? { gone: out.gone } : {}), cancel: r.pending ? [r.pending.id] : [] }, {}, posOf(r.id))
  }
  const undoRemove = () => {
    if (!gone) return
    commit(restoreRow(fresh().rows, gone))
    startRead(gone.row)
    setGone(null)
  }
  /** Opens the field on a row: its words, and his own number written the way he'd type it */
  const open = (r: MealItem) => {
    // A plan line he might change: its own number is read now, so the total never waits on a hidden read
    if (r.plan && !ctx.j.itemKcal?.[itemKey(r.text)]) act.askKcal(r.text)
    setDraft({ edit: { id: r.id, text: r.own && r.kcal !== undefined ? `${r.text} ${r.kcal} cal`.trim() : r.text }, typing: undefined })
  }
  function retry(r: MealItem) {
    const p = r.pending
    if (!p) return
    if (logged) act.retry(p.id)
    else {
      const again: MealItem = { ...r, pending: { id: p.id, since: Date.now(), ...(p.voice ? { voice: true as const } : {}), ...(p.by ? { by: p.by } : {}) } }
      commit(fresh().rows.map(x => (x.id === r.id ? again : x)))
      readRow(who, again)
    }
    setDraft({ edit: undefined })
    ;(document.activeElement as HTMLElement | null)?.blur?.()
  }

  const shown = inPlace(rows, false)
  /** His version's spinner shows once its line has been calculating for the quiet second */
  const lineSpinning = (r: MealItem) => {
    const line = r.for ? rows.find(x => x.id === r.for) : undefined
    return !!line && waitsOnLine(rows, r, now) && spinning(line, now)
  }
  const editing = edit ? rows.find(r => r.id === edit.id) : undefined
  const hints = typing !== undefined ? suggest(ctx.j, mealId, typing, shown.filter(r => !r.struck).map(r => r.text)).slice(0, 3) : []
  const head = l ? `${l.status === 'skip' ? 'Skipped' : 'Logged'} ${fmtTime(l.at % 1440)}` : undefined
  const nothing = nothingToLog(view)
  // The meal's number: nothing when there's nothing to log; "Calculating" while it depends on a read that has
  // run past its first quiet second; otherwise the number (food that needs calories counts as nothing until he
  // adds it). A number that comes within that second just appears, fading in.
  const number = nothing ? null
    : busy ? <span className="mls-head__kcal is-busy"><i className="mls-spin" />Calculating</span>
    : <span key={fmtKcal(total)} className="mls-head__kcal is-in">{fmtKcal(total)} cal</span>

  const status = (r: MealItem) => {
    if (r.plan) return null   // plan lines show no number
    const s = waitsOnLine(rows, r, now) ? 'calculating' : rowState(r, now)
    if (s === 'needs') return <WarnIcon />
    // Offline: no spinner and no mark; the second line says it's waiting for the internet
    // His version waits with its line, so its number and the total appear together
    if (s === 'calculating') return online && (spinning(r, now) || lineSpinning(r)) ? <span className="mls-spin" role="img" aria-label="Calculating calories" /> : null
    if (r.kcal === undefined) return null
    return <span className="mls-num">{r.own ? '' : '~'}{r.kcal.toLocaleString('en-IN')}</span>
  }

  const renderRow = (r: MealItem) => {
    const struck = !!r.struck
    const note = rowNote(r, online, now)
    const cls = ['mls-row', struck && 'is-struck', edit?.id === r.id && 'is-editing', edit && edit.id !== r.id && 'is-dim'].filter(Boolean).join(' ')
    return (
      <div key={r.id} className={cls} data-row={r.id}>
        <button type="button" className="mls-row__main" disabled={struck} onClick={() => open(r)}>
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
    list.splice(Math.max(0, Math.min(gone.pos < 0 ? list.length : gone.pos, list.length)), 0, (
      <div key={`gone-${gone.row.id}`} className="mls-row mls-row--gone" role="status">
        <span>Removed</span>
        <button type="button" className="mls-undo" onClick={undoRemove}>Undo</button>
      </div>
    ))
  }

  const needsHere = !!editing && rowState(editing) === 'needs'
  const bar = (
    <div className="mls-bar" data-bar key={edit?.id ?? 'add'}>
      {needsHere && (
        <p className="mls-bar__note">
          Calories not found. Add them at the end, like 210 cal.
          {editing!.pending && (!!editing!.text.trim() || !!editing!.pending.voice) && <> <button type="button" onClick={() => retry(editing!)}>Try again</button></>}
        </p>
      )}
      {hints.length > 0 && (
        <div className="mls-hints" role="list" aria-label="Suggestions">
          {hints.map(f => <button key={f.words} type="button" role="listitem" className="mls-hint" onClick={() => add(f.words, true)}>{f.words}</button>)}
        </div>
      )}
      <div className="mls-bar__row">
        {edit
          ? <Grow value={edit.text} label="What you had" onChange={v => setDraft({ edit: { ...edit, text: v } })} onEnter={closeBar} />
          : <Grow value={typing ?? ''} placeholder="Add food" label="Add food" onChange={v => setDraft({ typing: v })} onEnter={() => { const w = (typing ?? '').trim(); if (w) add(w, true) }} />}
        {edit
          ? <button type="button" className="mls-send" aria-label="Save" onClick={closeBar}><TickIcon /></button>
          : <button type="button" className="mls-send" aria-label="Add" disabled={!typing?.trim()} onClick={() => { const w = (typing ?? '').trim(); if (w) add(w, true) }}><SendIcon /></button>}
      </div>
    </div>
  )

  const footer = barOpen ? bar : (
    <>
      {total.needs > 0 && <p className="mls-hint-line"><i className="mls-needs" />{needsHint(total.needs)}</p>}
      {logged ? (
        <>
          <button className="sheet-btn sheet-btn--main" onClick={onClose}>Done</button>
          <button className="mls-link" onClick={act.undo}>Undo this log</button>
        </>
      ) : (
        <>
          {/* Never off for a read: it logs the rows on screen, and numbers still coming fill in by themselves */}
          <button className="sheet-btn sheet-btn--main" disabled={!logged && nothing}
            onClick={() => { const v = fresh(); act.log(v, !changed(v)) }}>{mainLabel(view)}</button>
          <button className="mls-link" onClick={act.skip}>Skipped it</button>
        </>
      )}
    </>
  )

  const header = (
    <div className="mls-head">
      <Art name={m.icon} color={MEAL_COLOR[m.icon]} size={22} />
      <h2 className="mls-head__title">{m.name}</h2>
      {number}
      {head && <p className="mls-head__line">{head}</p>}
    </div>
  )

  return (
    <Sheet onClose={onClose} label={m.name} header={header} footer={footer} area={area} grab={!barOpen}>
      <div className="mls-list">
        {list}
        {typing === undefined && (
          <button type="button" className="mls-row mls-row--action" onClick={() => setDraft({ typing: '', edit: undefined })}><PlusIcon />Add item</button>
        )}
      </div>
    </Sheet>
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
const SendIcon = () => svg(<path d="M12 19V5M6 11l6-6 6 6" />, 20)
const WarnIcon = () => (
  <span className="mls-warn" role="img" aria-label="Needs calories">{svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5v.01" /></>, 20)}</span>
)
