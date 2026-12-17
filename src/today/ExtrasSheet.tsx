/*
  Extras: a meal with no plan. Header "Extras" with the day's extras total on the right, the day's
  extras as rows, "Add food" at the end, and "Done".

  Send adds a row at once. Its number follows, the same as food added to a meal (extras.ts, edit.ts):
  remembered food first (no read), "210 cal" at the end is his own number, otherwise the reader
  (useFoodQueue finishes it). Tap a row to change it in the field; the cross removes it, with Undo
  for 5 seconds. A row that needs calories opens with "Calories not found…" and Try again.
  Every change saves straight away: extras are already eaten.
*/
import { useEffect, useRef, useState } from 'react'
import { Sheet } from './Sheet'
import { Art } from './Art'
import type { Journal, MealItem } from './log'
import { rowNote, rowState, spinning, totalBusy, fmtKcal } from './meal'
import { addExtra, changeExtra, extraName, extraRow, extrasTotal, EXTRAS, removeExtra, undoExtra, type ExtrasStep, type GoneExtra } from './extras'
import { suggest } from './foods'
import { dropVoice } from '../lib/readFood'
import { deviceId } from './merge'
import { useVisibleArea } from '../lib/viewport'
import { AddRow, FoodRow, MainButton, NeedsLine, RowList, SheetHeader, TypingBar, type RowStatus } from './kit'
import { blur, useOnline, useRemoved, useTapAway, withRemoved } from './kitHooks'
import { needsHint } from './meal'
import { ICON } from './palette'

export interface ExtrasActions {
  /** The journal as it is right now */
  current: () => Journal
  /** Saves a change (through store(), so it syncs) */
  save: (j: Journal) => void
  /** A row that needs calories tries again from the start */
  retry: (pendingId: string) => void
  /** When food added now was eaten (minutes into the day) */
  at: () => number
}

export function ExtrasSheet({ j, dayKey, adding, focus, onClose, act }: {
  j: Journal; dayKey: string
  /** Opened from the plus sheet: the field is ready for food */
  adding?: boolean
  /** Opened from an extra's tile: that row is shown, nothing is being changed */
  focus?: string
  /** read: food he added is still being read */
  onClose: (reading: boolean) => void
  act: ExtrasActions
}) {
  const extras = j.days[dayKey]?.extras ?? []
  const rows = extras.map(extraRow)
  const [typing, setTyping] = useState<string | undefined>(adding ? '' : undefined)
  const [edit, setEdit] = useState<{ id: string; text: string } | undefined>()
  const barOpen = typing !== undefined || !!edit
  const area = useVisibleArea(barOpen)
  const online = useOnline()
  const [gone, setGone] = useRemoved<GoneExtra>()
  // Food added while the sheet was open: if it's still being read when it closes, the toast says so
  const added = useRef(new Set<string>())
  // Voice notes removed and not brought back: dropped from the phone when the sheet closes
  const dropped = useRef(new Map<string, string>())
  useEffect(() => () => { for (const id of dropped.current.values()) void dropVoice(id) }, [])

  // Ticks while anything is being read: the spinner after 1 s, "Taking longer." after 8 s
  const [now, setNow] = useState(() => Date.now())
  const reading = rows.some(r => rowState(r) === 'calculating')
  useEffect(() => {
    if (!reading) return
    setNow(Date.now())
    const t = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(t)
  }, [reading])

  const step = (s: ExtrasStep, pos = -1) => {
    act.save(s.j)
    if (s.added?.pending) added.current.add(s.added.id)
    if (s.gone) {
      setGone({ item: s.gone, pos })
      const p = s.gone.row.pending
      if (p?.voice) dropped.current.set(s.gone.row.id, p.id)
    }
  }
  const posOf = (id: string) => rows.findIndex(r => r.id === id)
  const send = (words: string) => step(addExtra(act.current(), dayKey, words, act.at()))

  /** The field closes: a row keeps its new words (none: the cross); Add food sends its words */
  function closeBar() {
    if (edit) step(changeExtra(act.current(), dayKey, edit.id, edit.text, act.at()), posOf(edit.id))
    else if (typing?.trim()) send(typing.trim())
    setEdit(undefined); setTyping(undefined)
    blur()
  }
  useTapAway(barOpen, closeBar)

  // The tile's row in view when it opens; the row being changed stays in view as the keyboard comes up
  useEffect(() => {
    const id = edit?.id ?? focus
    if (id) document.querySelector(`[data-row="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [edit?.id, area?.height])   // eslint-disable-line react-hooks/exhaustive-deps -- scroll only when these change

  const close = () => {
    // Words still in the field are never lost: they're sent (or the row keeps them)
    if (barOpen) closeBar()
    const days = act.current().days[dayKey]?.extras ?? []
    onClose(days.some(x => x.id && added.current.has(x.id) && x.pending && !x.pending.stuck))
  }

  const remove = (r: MealItem) => step(removeExtra(act.current(), dayKey, r.id, act.at()), posOf(r.id))
  const undo = () => {
    if (!gone) return
    act.save(undoExtra(act.current(), dayKey, gone.item, act.at()))
    dropped.current.delete(gone.item.row.id)
    setGone(null)
  }
  /** Opens the field on a row: its words, and his own number written the way he'd type it */
  const open = (r: MealItem) => {
    setTyping(undefined)
    setEdit({ id: r.id, text: r.own && r.kcal !== undefined ? `${r.text} ${r.kcal} cal`.trim() : r.text })
  }

  const status = (r: MealItem): RowStatus => {
    const s = rowState(r, now)
    if (s === 'needs') return 'needs'
    if (s === 'calculating') return online && spinning(r, now) ? 'spin' : null
    return r.kcal === undefined ? null : { kcal: r.kcal, own: r.own }
  }
  const list = withRemoved(rows.map((r, i) => (
    <FoodRow key={r.id} id={r.id} name={extraName(r, extras[i])} note={rowNote(r, online, now, false)} status={status(r)}
      editing={edit?.id === r.id} dim={!!edit && edit.id !== r.id} onOpen={() => open(r)}
      action={{ kind: 'cross', label: `Remove ${extraName(r, extras[i])}`, onClick: () => remove(r) }} />
  )), gone, gone?.item.row.id ?? '', undo)

  const total = extrasTotal(rows, now)
  const busy = total.calculating > 0 && totalBusy({ rows, planOff: true, planKcal: 0 }, now)
  const number = rows.length === 0 ? null : busy ? { busy: true as const } : { text: `${fmtKcal(total)} cal` }
  const header = <SheetHeader icon={<Art name="cookie" color={ICON.extra} size={22} />} title="Extras" number={number} />

  const editing = edit ? rows.find(r => r.id === edit.id) : undefined
  const needsHere = !!editing && rowState(editing) === 'needs'
  const p = editing?.pending
  // Trying again needs his words, or the recording, which is only on the phone that recorded it
  const canRetry = needsHere && !!p && (!!editing!.text.trim() || (!!p.voice && (!p.by || p.by === deviceId())))
  const retry = () => { if (p) act.retry(p.id); setEdit(undefined); blur() }
  const hints = typing !== undefined ? suggest(j, EXTRAS, typing, rows.map(r => r.text)).slice(0, 3) : []
  const bar = edit
    ? <TypingBar key={edit.id} id={edit.id} kind="edit" value={edit.text} label="What you had"
        onChange={v => setEdit({ ...edit, text: v })} onSubmit={closeBar}
        note={needsHere ? <>Calories not found. Add them at the end, like 210 cal.{canRetry && <> <button type="button" onClick={retry}>Try again</button></>}</> : undefined} />
    : <TypingBar key="add" id="add" kind="add" value={typing ?? ''} placeholder="Add food" label="Add food"
        onChange={v => setTyping(v)} onSubmit={() => { const w = (typing ?? '').trim(); if (w) { send(w); setTyping('') } }}
        chips={hints.map(f => f.words)} onChip={w => { send(w); setTyping('') }} />

  const footer = barOpen ? bar : (
    <>
      {total.needs > 0 && <NeedsLine text={needsHint(total.needs)} />}
      <MainButton onClick={close}>Done</MainButton>
    </>
  )

  return (
    <Sheet onClose={close} label="Extras" header={header} footer={footer} area={area} grab={!barOpen}>
      <RowList>
        {list}
        {typing === undefined && <AddRow label="Add food" onClick={() => { setEdit(undefined); setTyping('') }} />}
      </RowList>
    </Sheet>
  )
}
