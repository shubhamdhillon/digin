/*
  The sheet kit: the pieces every sheet is built from, once. The meal sheet set the rules.
  - SheetHeader: icon, title, and the number on the right (or "Calculating"), with a quiet line under it.
  - FoodRow and RemovedRow: rows straight on the sheet, with the dot, cross or arrow, spinner, number or mark.
  - TypingBar: the one field, on top of the keyboard, with outlined suggestion chips and a note line above it.
  - FinishLines: the finish promise, the same in setup and on the You page.
  - MainButton and QuietLink: one filled button per sheet; every other choice is a quiet text link.
  - ReadingField, Readings, Tags, LineField, ResultRow: the tape check's typed readings, reminders, names and result.
  - HoldButton, QuietList, InfoTiles, IconLine: Start over and Delete account. A danger button's way out is a filled
    SecondButton, not a quiet link.
  The behaviour behind them (useOnline, useTapAway, useRemoved, withRemoved) is in kitHooks.tsx.
  Styles in styles/components/kit.css.
*/
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createHold } from '../lib/hold'
import flag from '../assets/welcome/flag.webp'
import type { Finish, PaceTile } from '../onboarding/finish'
import type { Pace } from '../onboarding/answers'
import { Sheet } from './Sheet'
import { canPick, closedWith, monthGrid, openMonth, showBack, showForward, stepMonth, type Month } from './calendar'

/* ---------- Pace ---------- */

/** The paces as tiles in a row, each its name over what it changes (a finish date, or kilos). The picked one has the
    answer rows' purple ring. A month name too long for its tile is cut to three letters ("Late Feb"), on every tile. */
export function PaceTiles({ tiles, picked, onPick }: { tiles: PaceTile[]; picked?: Pace; onPick: (p: Pace) => void }) {
  const row = useRef<HTMLDivElement>(null)
  const [short, setShort] = useState(false)
  const key = tiles.map(t => t.text).join('|')
  useLayoutEffect(() => {
    const el = row.current
    if (!el) return
    const fit = () => {
      setShort(false)
      requestAnimationFrame(() => {
        const spans = [...el.querySelectorAll<HTMLElement>('.pace-tile span')]
        setShort(spans.some(s => s.scrollWidth > s.clientWidth))
      })
    }
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => watch.disconnect()
  }, [key])
  return (
    <div className="pace-tiles" role="group" aria-label="Choose your pace" ref={row}>
      {tiles.map(t => (
        <button key={t.pace} type="button" className="option-row pace-tile" aria-pressed={picked === t.pace} onClick={() => onPick(t.pace)}>
          <b>{t.name}</b><span>{short ? t.short : t.text}</span>
        </button>
      ))}
    </div>
  )
}

/* ---------- The calendar ---------- */

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const arrow = (d: string) => svg(<path d={d} />, 18)

/** A month to pick a day from: round arrows either side of the month and year, the weekday letters, then the days,
    weeks starting on Monday. Days less than 28 days from today are dimmed and can't be tapped (rules in calendar.ts).
    The arrows hide on the first and last months that can be shown. */
export function Calendar({ month, picked, today, onMonth, onPick }: {
  month: Month; picked?: string; today: string; onMonth: (m: Month) => void; onPick: (key: string) => void
}) {
  return (
    <div className="kit-cal">
      <div className="kit-cal__head">
        <button type="button" className="kit-cal__arrow" aria-label="Last month" hidden={!showBack(month, today)} onClick={() => onMonth(stepMonth(month, -1))}>{arrow('M15 5l-7 7 7 7')}</button>
        <b className="kit-cal__month" aria-live="polite">{MONTH_NAMES[month.m - 1]} {month.y}</b>
        <button type="button" className="kit-cal__arrow" aria-label="Next month" hidden={!showForward(month, today)} onClick={() => onMonth(stepMonth(month, 1))}>{arrow('M9 5l7 7-7 7')}</button>
      </div>
      <div className="kit-cal__grid" role="grid" aria-label={`${MONTH_NAMES[month.m - 1]} ${month.y}`}>
        {WEEKDAY_LETTERS.map((l, i) => <span key={`w${i}`} className="kit-cal__weekday" aria-hidden="true">{l}</span>)}
        {monthGrid(month).map((key, i) => key === null
          ? <span key={`b${i}`} />
          : (
            <button key={key} type="button" className="kit-cal__day" disabled={!canPick(key, today)} aria-pressed={key === picked}
              aria-label={new Date(`${key}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
              onClick={() => onPick(key)}>
              {Number(key.slice(8))}
            </button>
          ))}
      </div>
    </div>
  )
}

/** "Pick your date": the calendar in a sheet. It keeps its own pick until Done saves it; closing any other way
    (swiping down, tapping outside) changes nothing. Floats over whatever opened it, another sheet included. */
export function CalendarSheet({ value, today, onClose }: {
  value?: string; today: string; onClose: (picked: string | undefined) => void
}) {
  const [draft, setDraft] = useState(value && canPick(value, today) ? value : undefined)
  const [month, setMonth] = useState(() => openMonth(value, today))
  return (
    <Sheet float label="Pick your date" onClose={() => onClose(closedWith(value, draft, 'close'))}>
      <SheetHeader title="Pick your date" />
      <Calendar month={month} picked={draft} today={today} onMonth={setMonth} onPick={setDraft} />
      <MainButton disabled={!draft} onClick={() => onClose(closedWith(value, draft, 'done'))}>Done</MainButton>
    </Sheet>
  )
}

/* ---------- The finish ---------- */

/** Keeps a big line on one line: at its full size when it fits, otherwise shrunk to fit, never under 52px (--size-52).
    The whole line shrinks together, so every word stays the same size. Fits again when the width or the font changes. */
function useFitLine(ref: RefObject<HTMLElement | null>, text: string) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      el.style.fontSize = ''
      if (el.scrollWidth <= el.clientWidth) return
      const full = parseFloat(getComputedStyle(el).fontSize)
      const min = Math.min(full, 3.25 * parseFloat(getComputedStyle(document.documentElement).fontSize))   // --size-52 is 3.25rem
      el.style.fontSize = `${Math.max(min, Math.floor(full * (el.clientWidth / el.scrollWidth) * 2) / 2)}px`
    }
    fit()
    const watch = new ResizeObserver(fit)
    if (el.parentElement) watch.observe(el.parentElement)
    let live = true
    void document.fonts?.ready.then(() => { if (live) fit() })
    return () => { live = false; watch.disconnect() }
  }, [ref, text])
}

/** The finish promise: the flag, then three centred lines (the third left out when empty), and the why line in the
    faintest colour. One piece for setup's finish and pace steps and the You page's "Your new finish" sheet.
    small: the smaller flag, for a sheet. pace: the pace step's tighter layout (small flag, bigger number, no why line).
    children: under the lines. */
export function FinishLines({ f, small = false, pace = false, children }: { f: Finish; small?: boolean; pace?: boolean; children?: ReactNode }) {
  const big = useRef<HTMLParagraphElement>(null)
  useFitLine(big, f.big)
  return (
    <div className={`finish${small ? ' finish--small' : ''}${pace ? ' finish--pace' : ''}`}>
      <img className="finish__flag" src={flag} alt="" />
      <p className="finish__lead">{f.lead}</p>
      <p className="finish__big" ref={big}>{f.big}</p>
      {f.sub && <p className="finish__sub">{f.sub}</p>}
      {f.why && !pace && <p className="finish__why">{f.why}</p>}
      {children}
    </div>
  )
}

/* ---------- Header ---------- */

/** The number on the right of the title: nothing, "Calculating" with the spinner, or the number fading in */
export type HeadNumber = null | { busy: true } | { text: string }

export function SheetHeader({ icon, title, number, line }: { icon?: ReactNode; title: string; number?: HeadNumber; line?: string }) {
  return (
    <div className="kit-head">
      {icon}
      <h2 className="kit-head__title">{title}</h2>
      {number && ('busy' in number
        ? <span className="kit-head__kcal is-busy"><i className="kit-spin" />Calculating</span>
        : <span key={number.text} className="kit-head__kcal is-in">{number.text}</span>)}
      {line && <p className="kit-head__line">{line}</p>}
    </div>
  )
}

/* ---------- Rows ---------- */

/** What sits right of a row's words: nothing, the spinner, the mark, or the number */
export type RowStatus = null | 'spin' | 'needs' | { kcal: number; own?: boolean }

export function FoodRow({ id, name, note, status, added, struck, editing, dim, onOpen, action }: {
  id: string; name: string; note?: { text: string; tone?: string } | null; status: RowStatus
  added?: boolean; struck?: boolean; editing?: boolean; dim?: boolean
  onOpen: () => void
  /** The cross removes (or crosses out); the arrow puts a crossed-out line back. None: nothing on the right. */
  action?: { kind: 'cross' | 'back'; label: string; onClick: () => void }
}) {
  const cls = ['kit-row', struck && 'is-struck', editing && 'is-editing', dim && 'is-dim'].filter(Boolean).join(' ')
  return (
    <div className={cls} data-row={id}>
      <button type="button" className="kit-row__main" disabled={struck} onClick={onOpen}>
        <b>{added && <i className="kit-dot" aria-label="Added" />}{name}</b>
        {note && <span className={note.tone ? `is-${note.tone}` : undefined}>{note.text}</span>}
      </button>
      {status === 'spin' ? <span className="kit-spin" role="img" aria-label="Calculating calories" />
        : status === 'needs' ? <WarnIcon />
        : status ? <span className="kit-num">{status.own ? '' : '~'}{status.kcal.toLocaleString('en-IN')}</span>
        : null}
      {action && (
        <button type="button" className="kit-icon" aria-label={action.label} onClick={action.onClick}>
          {action.kind === 'back' ? <BackIcon /> : <CrossIcon />}
        </button>
      )}
    </div>
  )
}

export function RemovedRow({ onUndo }: { onUndo: () => void }) {
  return (
    <div className="kit-row kit-row--gone" role="status">
      <span>Removed</span>
      <button type="button" className="kit-undo" onClick={onUndo}>Undo</button>
    </div>
  )
}

/** The last row of a list: Add item, Add food… in the accent colour */
export function AddRow({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" className="kit-row kit-row--action" onClick={onClick}><PlusIcon />{label}</button>
}

export function RowList({ children }: { children: ReactNode }) {
  return <div className="kit-list">{children}</div>
}

/* ---------- The typing bar ---------- */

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
    <textarea ref={ref} className="kit-bar__text" rows={1} value={value} placeholder={placeholder} aria-label={label}
      enterKeyHint={placeholder ? 'send' : 'done'} autoCapitalize="sentences"
      onChange={ev => onChange(ev.target.value.replace(/\n/g, ' '))}
      onKeyDown={ev => { if (ev.key === 'Enter') { ev.preventDefault(); onEnter() } }} />
  )
}

/** Outlined chips, names only: one line that scrolls sideways, or (wrap) centred lines, like Walk's times */
/** Outlined choices. marked: the one to point out with the small accent dot (water's usual size). */
/** on: the picked ones, as a choice (training days, the weigh-in day): outlined in the accent colour. */
export function Chips({ items, onPick, label = 'Suggestions', wrap = false, marked, on }: {
  items: string[]; onPick: (s: string) => void; label?: string; wrap?: boolean; marked?: string; on?: string[]
}) {
  if (!items.length) return null
  return (
    <div className={wrap ? 'kit-hints kit-hints--wrap' : 'kit-hints'} role={on ? 'group' : 'list'} aria-label={label}>
      {items.map(s => (
        <button key={s} type="button" role={on ? undefined : 'listitem'} className="kit-hint" onClick={() => onPick(s)} aria-current={s === marked ? 'true' : undefined}
          aria-pressed={on ? on.includes(s) : undefined}>
          {s === marked && <i className="kit-dot" aria-hidden="true" />}{s}
        </button>
      ))}
    </div>
  )
}

/**
 * The field on top of the keyboard. Give it a key per row being changed, so each opens fresh, cursor at the end.
 * kind: 'add' (send arrow, off while empty), 'edit' (tick), or 'busy' (the spinner in place of the send arrow).
 * note: one quiet line above it ("Calories not found…", "Taking longer."). chips: suggestions just above it.
 */
export function TypingBar({ id, kind, value, placeholder, label, onChange, onSubmit, note, chips, onChip }: {
  id: string; kind: 'add' | 'edit' | 'busy'; value: string; placeholder?: string; label: string
  onChange: (v: string) => void; onSubmit: () => void
  note?: ReactNode; chips?: string[]; onChip?: (s: string) => void
}) {
  const submit = () => { if (kind !== 'busy' && (kind === 'edit' || value.trim())) onSubmit() }
  return (
    <div className="kit-bar" data-bar data-for={id}>
      {note && <p className="kit-bar__note">{note}</p>}
      {chips && onChip && <Chips items={chips} onPick={onChip} />}
      <div className="kit-bar__row">
        <Grow value={value} placeholder={placeholder} label={label} onChange={onChange} onEnter={submit} />
        {kind === 'edit' ? <button type="button" className="kit-send" aria-label="Save" onClick={submit}><TickIcon /></button>
          : kind === 'busy' ? <span className="kit-send kit-send--busy" role="img" aria-label="Calculating"><i className="kit-spin" /></span>
          : <button type="button" className="kit-send" aria-label="Add" disabled={!value.trim()} onClick={submit}><SendIcon /></button>}
      </div>
    </div>
  )
}

/* ---------- Buttons ---------- */

/** The one filled button on a sheet. danger: erasing or deleting for good (Start over), in the danger colour. */
export function MainButton({ onClick, disabled, danger, children }: { onClick: () => void; disabled?: boolean; danger?: boolean; children: ReactNode }) {
  return <button className={`sheet-btn sheet-btn--main${danger ? ' sheet-btn--danger' : ''}`} disabled={disabled} onClick={onClick}>{children}</button>
}

/**
 * The danger button that has to be held (Delete account): 1.5 s fills it from the left, then onDone. Letting go early
 * empties it, does nothing, and shows "Keep holding." under it for 2 seconds. Enter or Space held works the same.
 * Activated with no press or key held first (how a screen reader activates it): onConfirm, to ask in another way.
 * Give it a new key to use it again after onDone.
 */
export function HoldButton({ onDone, onConfirm, disabled, children }: {
  onDone: () => void; onConfirm: () => void; disabled?: boolean; children: ReactNode
}) {
  const [holding, setHolding] = useState(false)
  const [hint, setHint] = useState(false)
  const done = useRef(onDone)
  done.current = onDone
  const hold = useMemo(() => createHold(() => { setHolding(false); done.current() }), [])
  const pressed = useRef(false)
  const hintTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => { hold.release(); window.clearTimeout(hintTimer.current) }, [hold])
  const down = () => { if (disabled) return; pressed.current = true; setHolding(true); hold.press() }
  const up = () => {
    setHolding(false)
    if (!hold.release()) return
    setHint(true)
    window.clearTimeout(hintTimer.current)
    hintTimer.current = window.setTimeout(() => setHint(false), 2000)
  }
  const isKey = (k: string) => k === 'Enter' || k === ' '
  return (
    <>
      <button type="button" className={`sheet-btn sheet-btn--main sheet-btn--danger kit-hold${holding ? ' is-holding' : ''}`} disabled={disabled}
        onPointerDown={down} onPointerUp={up} onPointerLeave={up} onPointerCancel={up}
        onContextMenu={ev => ev.preventDefault()}
        onKeyDown={ev => { if (isKey(ev.key)) { ev.preventDefault(); if (!ev.repeat) down() } }}
        onKeyUp={ev => { if (isKey(ev.key)) { ev.preventDefault(); up(); pressed.current = false } }}
        onClick={() => {
          // After a press or a key, the hold decides. A click with neither before it is a screen reader's activation.
          if (pressed.current) { pressed.current = false; return }
          onConfirm()
        }}>
        <span className="kit-hold__fill" aria-hidden="true" />
        <span className="kit-hold__label">{children}</span>
      </button>
      <p className="kit-hold__hint" aria-live="polite">{hint ? 'Keep holding.' : ''}</p>
    </>
  )
}

/** The other real answer, in a soft fill. At most one per sheet. */
export function SecondButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <button className="sheet-btn sheet-btn--second" onClick={onClick}>{children}</button>
}

/** A way out (Change it, Cancel, Not now): a quiet text link. icon and tall: "Download a copy first", at least 48px. */
export function QuietLink({ onClick, icon, tall, children }: { onClick: () => void; icon?: ReactNode; tall?: boolean; children: ReactNode }) {
  return <button className={`kit-link${tall ? ' kit-link--tall' : ''}`} onClick={onClick}>{icon}{children}</button>
}

/** What goes, as a plain list in one quiet block: an icon and the words, nothing to tap */
export function QuietList({ items }: { items: { icon: ReactNode; text: string }[] }) {
  return <ul className="kit-qlist">{items.map(x => <li key={x.text}>{x.icon}<span>{x.text}</span></li>)}</ul>
}

/** A row of small tiles, an icon over a word each, nothing to tap */
export function InfoTiles({ items }: { items: { icon: ReactNode; text: string }[] }) {
  return <ul className="kit-tiles">{items.map(x => <li key={x.text}>{x.icon}<span>{x.text}</span></li>)}</ul>
}

/** One quiet line with an icon before it ("You stay signed in.") */
export function IconLine({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <p className="kit-iconline">{icon}<span>{children}</span></p>
}

/** A quiet line of text on the sheet */
export function QuietLine({ children }: { children: ReactNode }) {
  return <p className="kit-quiet">{children}</p>
}

/** The quiet line above the main button: what still needs calories. With onClick, tapping it opens that food. */
export function NeedsLine({ text, onClick }: { text: string; onClick?: () => void }) {
  if (onClick) return <button type="button" className="kit-hint-line kit-hint-line--tap" onClick={onClick}><i className="kit-needs" />{text}</button>
  return <p className="kit-hint-line"><i className="kit-needs" />{text}</p>
}

/** A row that opens something: an icon, the label, a value on the right in muted text, a small chevron.
    On a card (the You page) or straight on a sheet (a "why" sheet's Built from). hint: the value in the hint colour. */
export function NavRow({ icon, label, value, hint, disabled, onClick }: {
  icon: ReactNode; label: string; value?: string; hint?: boolean; disabled?: boolean; onClick: () => void
}) {
  return (
    <button type="button" className="kit-navrow" onClick={onClick} disabled={disabled}>
      <span className="kit-navrow__icon">{icon}</span>
      <span className="kit-navrow__label">{label}</span>
      {value !== undefined && <span className={`kit-navrow__value${hint ? ' is-hint' : ''}`}>{value}</span>}
      <span className="kit-navrow__caret">{ChevronIcon()}</span>
    </button>
  )
}

/* ---------- Readings (the tape check) ---------- */

/**
 * One typed reading in a box, its label above ("First") and its unit inside. Starts as it's given (empty for a new
 * reading), on the decimal keyboard; never snapped. allow: what may be typed at all (a partial number).
 * step: − and + beside it that move the number by that much, off while it's empty (a lift's weight).
 */
export function ReadingField({ label, unit, value, allow, onChange, step, disabled, numeric = 'decimal', autoFocus }: {
  label: string; unit?: string; value: string; allow: RegExp; onChange: (v: string) => void
  step?: number; disabled?: boolean; numeric?: 'decimal' | 'numeric'; autoFocus?: boolean
}) {
  const n = Number(value.replace(',', '.'))
  const has = value.trim() !== '' && Number.isFinite(n)
  const nudge = (by: number) => onChange(String(Math.max(0, Math.round((n + by) * 100) / 100)))
  const box = (
    <span className={`kit-read__box${disabled ? ' is-off' : ''}`}>
      <input inputMode={numeric} enterKeyHint="done" aria-label={label} value={disabled ? '' : value} disabled={disabled} autoFocus={autoFocus}
        onChange={ev => { if (allow.test(ev.target.value)) onChange(ev.target.value) }}
        onKeyDown={ev => { if (ev.key === 'Enter') (ev.target as HTMLInputElement).blur() }} />
      {unit && <small>{unit}</small>}
    </span>
  )
  return (
    <label className="kit-read">
      <span className="kit-read__label">{label}</span>
      {step ? (
        <span className="kit-read__step">
          <button type="button" className="kit-read__btn" aria-label={`Less, ${step} ${unit ?? ''}`} disabled={disabled || !has || n - step < 0} onClick={() => nudge(-step)}>−</button>
          {box}
          <button type="button" className="kit-read__btn" aria-label={`More, ${step} ${unit ?? ''}`} disabled={disabled || !has} onClick={() => nudge(step)}>+</button>
        </span>
      ) : box}
    </label>
  )
}

/** Readings side by side: two or three boxes in a row */
export function Readings({ children }: { children: ReactNode }) {
  return <div className="kit-reads">{children}</div>
}

/** A titled group of fields on a sheet (one lift: its name over its weight and reps) */
export function FieldGroup({ title, children }: { title: string; children: ReactNode }) {
  return <section className="kit-group" aria-label={title}><b className="kit-group__title">{title}</b>{children}</section>
}

/** Small reminder tags in a row ("Morning", "Before food"): words only, not buttons */
export function Tags({ items }: { items: string[] }) {
  return <ul className="kit-tags">{items.map(s => <li key={s} className="kit-tag">{s}</li>)}</ul>
}

/** A one-line text field with its label above (a lift's name) */
export function LineField({ label, value, placeholder, onChange, onFocus }: {
  label: string; value: string; placeholder?: string; onChange: (v: string) => void; onFocus?: () => void
}) {
  return (
    <label className="kit-read">
      <span className="kit-read__label">{label}</span>
      <span className="kit-read__box kit-read__box--text">
        <input value={value} placeholder={placeholder} aria-label={label} enterKeyHint="done" maxLength={40} autoCapitalize="sentences"
          onChange={ev => onChange(ev.target.value)} onFocus={onFocus}
          onKeyDown={ev => { if (ev.key === 'Enter') (ev.target as HTMLInputElement).blur() }} />
      </span>
    </label>
  )
}

/**
 * One line of a result: the label, the value under it ("88 → 86 cm"), the change word on the right, and a small line
 * under it all. quiet: the word in the muted colour ("About the same", "Held"). With onClick it opens to correct.
 */
export function ResultRow({ label, value, word, quiet, note, onClick }: {
  label: string; value?: string; word?: string; quiet?: boolean; note?: string; onClick?: () => void
}) {
  const body = (
    <>
      <span className="kit-result__main">
        <b className="kit-result__label">{label}</b>
        {value && <span className="kit-result__value">{value}</span>}
      </span>
      {word && <span className={`kit-result__word${quiet ? ' is-quiet' : ''}`}>{word}</span>}
      {note && <span className="kit-result__note">{note}</span>}
    </>
  )
  return onClick
    ? <button type="button" className="kit-result" onClick={onClick}>{body}</button>
    : <div className="kit-result">{body}</div>
}

/* ---------- Icons, drawn in the text colour ---------- */
const svg = (d: ReactNode, size = 18) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
)
export const CrossIcon = () => svg(<path d="M7 7l10 10M17 7 7 17" />, 16)
export const BackIcon = () => svg(<><path d="M5 12a7 7 0 1 0 2.05-4.95" /><path d="M5 4v4h4" /></>, 16)
export const ChevronIcon = () => svg(<path d="M9.5 6l6 6-6 6" />, 14)
export const PlusIcon = () => svg(<path d="M12 5v14M5 12h14" />)
export const TickIcon = () => svg(<path d="M5 12.5l4.5 4.5L19 7.5" />)
export const SendIcon = () => svg(<path d="M12 19V5M6 11l6-6 6 6" />, 20)
export const WarnIcon = () => (
  <span className="kit-warn" role="img" aria-label="Needs calories">{svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5v.01" /></>, 20)}</span>
)

/**
 * A number with − and + either side (the weight sheet). Tapping the number types it, on a decimal keyboard.
 * read: what typed text counts as a number (null when it doesn't); onChange gets null while the text isn't one.
 * typing: told when the keyboard opens and closes, so the sheet can sit on it.
 */
export function NumberStep({ value, step, min, max, unit, label, read, show, onChange, typing }: {
  value: number; step: number; min: number; max: number; unit: string; label: string
  read: (text: string) => number | null; show: (n: number) => string
  onChange: (n: number | null) => void; typing?: (on: boolean) => void
}) {
  const [text, setText] = useState<string | null>(null)
  const nudge = (by: number) => onChange(Math.min(max, Math.max(min, Math.round((value + by) / step) * step)))
  const start = () => { setText(show(value)); typing?.(true) }
  const stop = () => {
    // Text that isn't a number we take goes back to the last one that was
    if (text !== null && read(text) === null) onChange(value)
    setText(null)
    typing?.(false)
  }
  return (
    <div className="kit-step" role="group" aria-label={label}>
      <button type="button" className="kit-step__btn" aria-label={`Less, ${step} ${unit}`} onClick={() => nudge(-step)} disabled={value <= min}>−</button>
      {text === null
        ? <button type="button" className="kit-step__num" onClick={start} aria-label={`${show(value)} ${unit}. Tap to type it`}>{show(value)}<small>{unit}</small></button>
        : (
          <label className="kit-step__num is-typing">
            <input autoFocus inputMode="decimal" enterKeyHint="done" aria-label={label} value={text}
              onChange={ev => {
                const t = ev.target.value
                // Digits and one point (or comma), one decimal at most
                if (!/^\d{0,3}([.,]\d?)?$/.test(t)) return
                setText(t)
                onChange(read(t))
              }}
              onBlur={stop} onKeyDown={ev => { if (ev.key === 'Enter') (ev.target as HTMLInputElement).blur() }} />
            <small>{unit}</small>
          </label>
        )}
      <button type="button" className="kit-step__btn" aria-label={`More, ${step} ${unit}`} onClick={() => nudge(step)} disabled={value >= max}>+</button>
    </div>
  )
}
