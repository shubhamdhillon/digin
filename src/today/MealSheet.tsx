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
import { useEffect, useRef, useState } from 'react'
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
import { AddRow, FoodRow, MainButton, NeedsLine, QuietLink, RowList, SheetHeader, TypingBar, type RowStatus } from './kit'
import { blur, useOnline, useRemoved, useTapAway, withRemoved } from './kitHooks'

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
  const [gone, setGone] = useRemoved<Removed>()

  /** Saves what the words did: rows, reads to start or stop, the line's number, his own number, Undo */
  function apply(c: Change, patch: Partial<Draft> = {}, pos = -1) {
    for (const id of c.cancel ?? []) cancelRead(id)
    commit(c.rows, patch)
    if (c.read) startRead(c.read)
    if (c.line && !logged && counted({ rows: c.rows, planOff: false }).struck.some(x => x.text === c.line!.text)) act.askKcal(c.line.text)
    if (c.learn) act.learn([c.learn])
    if (c.gone) setGone({ item: c.gone, pos })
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
    blur()
  }

  // While the field is open, the first tap anywhere outside it saves and closes the field only
  useTapAway(barOpen, closeBar)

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
    commit(restoreRow(fresh().rows, gone.item))
    startRead(gone.item.row)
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
    blur()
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
  const number = nothing ? null : busy ? { busy: true as const } : { text: `${fmtKcal(total)} cal` }

  const status = (r: MealItem): RowStatus => {
    if (r.plan) return null   // plan lines show no number
    const s = waitsOnLine(rows, r, now) ? 'calculating' : rowState(r, now)
    if (s === 'needs') return 'needs'
    // Offline: no spinner and no mark; the second line says it's waiting for the internet
    // His version waits with its line, so its number and the total appear together
    if (s === 'calculating') return online && (spinning(r, now) || lineSpinning(r)) ? 'spin' : null
    if (r.kcal === undefined) return null
    return { kcal: r.kcal, own: r.own }
  }

  const list = withRemoved(shown.map(r => {
    const struck = !!r.struck
    return (
      <FoodRow key={r.id} id={r.id} name={rowName(r)} note={rowNote(r, online, now, !logged)} status={status(r)}
        added={!r.plan} struck={struck} editing={edit?.id === r.id} dim={!!edit && edit.id !== r.id} onOpen={() => open(r)}
        action={r.plan && struck
          ? { kind: 'back', label: `Put ${rowName(r)} back`, onClick: () => unstrike(r.id) }
          : { kind: 'cross', label: r.plan ? `Cross out ${rowName(r)}` : `Remove ${rowName(r)}`, onClick: () => (r.plan ? strike(r) : remove(r)) }} />
    )
  }), gone, gone?.item.row.id ?? '', undoRemove)

  const needsHere = !!editing && rowState(editing) === 'needs'
  const canRetry = needsHere && !!editing!.pending && (!!editing!.text.trim() || !!editing!.pending.voice)
  const addTyped = () => { const w = (typing ?? '').trim(); if (w) add(w, true) }
  const bar = edit
    ? <TypingBar key={edit.id} id={edit.id} kind="edit" value={edit.text} label="What you had"
        onChange={v => setDraft({ edit: { ...edit, text: v } })} onSubmit={closeBar}
        note={needsHere ? <>Calories not found. Add them at the end, like 210 cal.{canRetry && <> <button type="button" onClick={() => retry(editing!)}>Try again</button></>}</> : undefined} />
    : <TypingBar key="add" id="add" kind="add" value={typing ?? ''} placeholder="Add food" label="Add food"
        onChange={v => setDraft({ typing: v })} onSubmit={addTyped}
        chips={hints.map(f => f.words)} onChip={w => add(w, true)} />

  const footer = barOpen ? bar : (
    <>
      {total.needs > 0 && <NeedsLine text={needsHint(total.needs)} />}
      {logged ? (
        <>
          <MainButton onClick={onClose}>Done</MainButton>
          <QuietLink onClick={act.undo}>Undo this log</QuietLink>
        </>
      ) : (
        <>
          {/* Never off for a read: it logs the rows on screen, and numbers still coming fill in by themselves */}
          <MainButton disabled={nothing} onClick={() => { const v = fresh(); act.log(v, !changed(v)) }}>{mainLabel(view)}</MainButton>
          <QuietLink onClick={act.skip}>Skipped it</QuietLink>
        </>
      )}
    </>
  )

  const header = <SheetHeader icon={<Art name={m.icon} color={MEAL_COLOR[m.icon]} size={22} />} title={m.name} number={number} line={head} />

  return (
    <Sheet onClose={onClose} label={m.name} header={header} footer={footer} area={area} grab={!barOpen}>
      <RowList>
        {list}
        {typing === undefined && <AddRow label="Add item" onClick={() => setDraft({ typing: '', edit: undefined })} />}
      </RowList>
    </Sheet>
  )
}
