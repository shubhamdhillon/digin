/* The You page's sheets: change an answer (with what it changes), why a number is what it is, feedback, and the check before signing out. */
import { useEffect, useState, type ReactNode } from 'react'
import { Sheet, SheetHead } from './Sheet'
import { Chips, FinishLines, MainButton, NumberStep, PaceTiles, QuietLine, QuietLink, SecondButton, TypingBar } from './kit'
import { dateDraft, finishOf, keepText, paceTiles, pickedPace } from '../onboarding/finish'
import type { Pace } from '../onboarding/answers'
import { makeError, makePlan } from '../lib/makePlan'
import { MakingScreen } from '../components/PlanMake'
import { setupQuestion } from '../screens/Onboarding'
import { useVisibleArea } from '../lib/viewport'
import type { Answers } from '../onboarding/answers'
import { DAY_NAME, WEEKDAYS, type Weekday } from './plan'
import { MAX_KG, MIN_KG, readKg } from './weight'
import { AnswerRow, Line } from './YouView'
import { HoldButton, IconLine, InfoTiles, QuietList } from './kit'
import { useOnline } from './kitHooks'
import iPlan from '@phosphor-icons/core/assets/regular/file-text.svg?raw'
import iDays from '@phosphor-icons/core/assets/regular/squares-four.svg?raw'
import iScale from '@phosphor-icons/core/assets/regular/scales.svg?raw'
import iTape from '@phosphor-icons/core/assets/regular/ruler.svg?raw'
import iFood from '@phosphor-icons/core/assets/regular/fork-knife.svg?raw'
import iPerson from '@phosphor-icons/core/assets/regular/user.svg?raw'
import iDownload from '@phosphor-icons/core/assets/regular/download-simple.svg?raw'
import {
  confirmLine, confirmRows, feedbackError, kgText, lowestTarget, olderPlan, PACE_LINE, paceSheetKind, remakeFor, onlyKeys, ROWS, tileWhy, trainingDays, withTrainingDays,
  type Effect, type RowId, type Tile,
} from './you'

const SHORT: Record<Weekday, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' }
const dayOf = (label: string) => WEEKDAYS.find(d => SHORT[d] === label || DAY_NAME[d] === label)!

const readWhole = (lo: number, hi: number) => (t: string) => {
  if (!/^\d{1,3}$/.test(t)) return null
  const n = Number(t)
  return n >= lo && n <= hi ? n : null
}
const readTarget = (lo: number) => (t: string) => { const n = readKg(t); return n !== null && n >= lo ? n : null }

/** What a number answer looks like in its sheet */
const NUMBERS: Partial<Record<RowId, { title: string; unit: string; step: number; min: (a: Answers) => number; max: number; key: 'weight' | 'height' | 'age' | 'target' }>> = {
  weight: { title: 'Your weight', unit: 'kg', step: 0.1, min: () => MIN_KG, max: MAX_KG, key: 'weight' },
  height: { title: 'Your height', unit: 'cm', step: 1, min: () => 140, max: 210, key: 'height' },
  age: { title: 'Your age', unit: 'years', step: 1, min: () => 18, max: 80, key: 'age' },
  target: { title: 'Your goal weight', unit: 'kg', step: 0.1, min: lowestTarget, max: MAX_KG, key: 'target' },
}

/** Change one answer: the setup question, then Save. What it moves is asked after, only when a plan number moves.
    start: a number to open on (the drift card's weigh-in trend). keep: his pick, when he comes back from the confirm sheet.
    nowKg: what he weighs now. */
export function EditSheet({ a, id, start, keep, nowKg, onClose, onSave }: {
  a: Answers; id: RowId; start?: number; keep?: Partial<Answers>; nowKg: number
  onClose: () => void; onSave: (patch: Partial<Answers>) => void
}) {
  const num = NUMBERS[id]
  const first = (): Answers => {
    if (keep) return { ...a, ...keep }
    if (id === 'date') return dateDraft(a)
    if (!num) return a
    const lo = num.min(a)
    const open = start ?? (num.key === 'target' ? a.target ?? (a.goal === 'muscle' ? nowKg + 3 : nowKg - 5) : a[num.key])
    const v = Math.min(num.max, Math.max(lo, Math.round(open / num.step) * num.step))
    return { ...a, [num.key]: Math.round(v * 10) / 10 }
  }
  const [draft, setDraft] = useState<Answers>(first)
  const [valid, setValid] = useState(true)
  const [typing, setTyping] = useState(false)
  const area = useVisibleArea(typing)
  const set = (p: Partial<Answers>) => setDraft(d => ({ ...d, ...onlyKeys(id, p) }))
  const patch = onlyKeys(id, draft)
  const q = ROWS[id].setup ? setupQuestion(ROWS[id].setup!) : null

  let title = ROWS[id].label, line: string | undefined, body: ReactNode = null
  if (q) {
    title = q.title(draft)
    line = q.help?.(draft)
    body = <div className="you-q">{q.body(draft, set, { next: () => {}, back: () => {} })}</div>
  } else if (num) {
    const lo = num.min(a)
    title = num.title
    if (id === 'target') line = 'Optional. With it, Journey shows how many kg are left.'
    const decimal = num.step < 1
    body = (
      <>
        <NumberStep value={draft[num.key] ?? lo} step={num.step} min={lo} max={num.max} unit={num.unit} label={num.title}
          read={id === 'target' ? readTarget(lo) : decimal ? readKg : readWhole(lo, num.max)}
          show={n => (decimal ? n.toFixed(1) : String(n))} typing={setTyping}
          onChange={n => { setValid(n !== null); if (n !== null) set({ [num.key]: n }) }} />
        {id === 'target' && <QuietLine>You weigh {kgText(nowKg)} kg now</QuietLine>}
      </>
    )
  } else if (id === 'days') {
    title = 'Which days do you train?'
    const on = trainingDays(draft)
    body = <Chips wrap label="Training days" items={WEEKDAYS.map(d => SHORT[d])} on={on.map(d => SHORT[d])}
      onPick={s => { const d = dayOf(s); set(withTrainingDays(draft, on.includes(d) ? on.filter(x => x !== d) : WEEKDAYS.filter(x => x === d || on.includes(x)))) }} />
  } else if (id === 'weighIn') {
    title = 'Which day do you weigh in?'
    body = <Chips wrap label="Weigh-in day" items={WEEKDAYS.map(d => DAY_NAME[d])} on={[DAY_NAME[draft.weighIn ?? 'mon']]}
      onPick={s => set({ weighIn: dayOf(s) })} />
  }

  return (
    <Sheet onClose={onClose} label={title} area={area}>
      <SheetHead title={title} line={line} />
      {body}
      {/* A setup question can be saved only once it's answered, as in setup. The finish shows its result before saving. */}
      <MainButton onClick={() => onSave(patch)} disabled={!valid || (q ? !q.ready(draft) : false)}>{id === 'date' ? 'Continue' : 'Save'}</MainButton>
      {id === 'target' && a.target !== undefined && !typing && <QuietLink onClick={() => onSave({ target: undefined })}>Remove goal weight</QuietLink>}
    </Sheet>
  )
}

/** After Continue on the finish question: the new promise, before it's saved. Keep closes and changes nothing. */
export function FinishSheet({ a, next, today, onClose, onSave }: {
  a: Answers; next: Answers; today: string; onClose: () => void; onSave: () => void
}) {
  const f = finishOf(next, today)
  return (
    <Sheet onClose={onClose} label="Your new finish">
      <SheetHead title="Your new finish" />
      {f && <FinishLines f={f} small />}
      <MainButton onClick={onSave}>Save</MainButton>
      <SecondButton onClick={onClose}>{keepText(a, today)}</SecondButton>
    </Sheet>
  )
}

/** "Your pace": on a plan the app made, the promise and the paces as tiles (a tap changes the lines straight away),
    then Continue. On an uploaded plan, or when every pace is already on the safe floor, it only shows the promise and why. */
export function PaceSheet({ a, today, onClose, onContinue }: {
  a: Answers; today: string; onClose: () => void; onContinue: (pace: Pace | undefined) => void
}) {
  const kind = paceSheetKind(a)
  // An older plan has no pace on record: no tile is picked until he picks one
  const [pace, setPace] = useState<Pace | undefined>(olderPlan(a) ? undefined : pickedPace(a))
  if (kind !== 'pick') {
    const f = finishOf(a, today)
    return (
      <Sheet onClose={onClose} label="Your pace">
        <SheetHead title="Your pace" />
        {f && <FinishLines f={f} small />}
        <QuietLine>{PACE_LINE[kind]}</QuietLine>
      </Sheet>
    )
  }
  const f = finishOf(a, today, pace)
  return (
    <Sheet onClose={onClose} label="Your pace">
      <SheetHead title="Your pace" />
      {f && <FinishLines f={{ ...f, why: '' }} small />}
      <PaceTiles tiles={paceTiles(a, today)} picked={pace} onPick={setPace} />
      <MainButton onClick={() => onContinue(pace)}>Continue</MainButton>
    </Sheet>
  )
}

/** The plan's meals made again for these answers (a new pace, or a change that moved the calories past the meals), over
    the whole You page: the making screen setup shows. Made, it hands back the new answers; Go back (after an error)
    leaves everything as it was. */
export function RemakeLayer({ at, onDone, onBack }: { at: Answers; onDone: (next: Answers) => void; onBack: () => void }) {
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let gone = false
    const wait = new Promise(r => setTimeout(r, 2400))   // long enough to see what is happening
    Promise.all([remakeFor(at, a => makePlan(a, 0, a.myCalories)), wait])
      .then(([next]) => { if (!gone) onDone(next) })
      .catch(e => { if (!gone) setError(makeError(e)) })
    return () => { gone = true }
    // Runs once per attempt, with the answers he had when he tapped Update
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt])
  return (
    <div className="you-remake">
      <MakingScreen error={error} onRetry={() => { setError(''); setAttempt(n => n + 1) }} onBack={onBack} />
    </div>
  )
}

/** After Save, when a plan number moves: what moves, old → new. Cancel goes back to the question with his pick kept. */
export function ConfirmSheet({ a, next, id, rows, onClose, onUpdate, onCancel }: {
  a: Answers; next: Answers; id: RowId; rows?: Effect[]; onClose: () => void; onUpdate: () => void; onCancel: () => void
}) {
  return (
    <Sheet onClose={onClose} label="Update your plan?">
      <SheetHead title="Update your plan?" line={confirmLine(next, id)} />
      <section className="you-fx" aria-label="What moves">
        {(rows ?? confirmRows(a, next)).map(r => <p key={r.label} className="you-fx__row"><span>{r.label}</span><b>{r.value}</b></p>)}
      </section>
      <MainButton onClick={onUpdate}>Update plan</MainButton>
      <SecondButton onClick={onCancel}>Cancel</SecondButton>
    </Sheet>
  )
}

/** Why a tile's number is what it is: the plan's reason, and the answers it's built from (each opens its own sheet) */
export function WhySheet({ a, tile, onClose, onRow }: { a: Answers; tile: Tile; onClose: () => void; onRow: (id: RowId) => void }) {
  const w = tileWhy(a, tile)
  return (
    <Sheet onClose={onClose} label={w.title}>
      <SheetHead title={w.title} line={w.line} />
      {w.from.length > 0 && (
        <section className="you-from">
          <p className="you-fx__title">Built from</p>
          {w.from.map(id => <AnswerRow key={id} a={a} id={id} onOpen={onRow} />)}
        </section>
      )}
    </Sheet>
  )
}

export const FEEDBACK_MAX = 2000

/** A message to the person who makes the app. Sent with the app's version; the text stays if it doesn't go. */
export function FeedbackSheet({ onClose, onSend }: { onClose: () => void; onSend: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const area = useVisibleArea(true)
  const send = async () => {
    if (!text.trim() || busy) return
    setBusy(true); setFailed('')
    const ok = await onSend(text.trim())
    setBusy(false)
    // Only offline is it about the internet
    if (!ok) setFailed(feedbackError(navigator.onLine !== false))
  }
  return (
    <Sheet onClose={onClose} label="Share feedback" area={area}>
      <SheetHead title="Share feedback" line="I read every message myself. Tell me what broke, what confused you, or what you'd change." />
      <TypingBar id="feedback" kind={busy ? 'busy' : 'add'} value={text} placeholder="Write here" label="Your message"
        onChange={v => { setText(v.slice(0, FEEDBACK_MAX)); setFailed('') }} onSubmit={() => void send()}
        note={failed || undefined} />
    </Sheet>
  )
}

/** Before signing out with changes only on this phone */
export function SignOutSheet({ n, onClose, onSignOut }: { n: number; onClose: () => void; onSignOut: () => void }) {
  const what = n === 1 ? '1 change is' : `${n} changes are`
  return (
    <Sheet onClose={onClose} label="Not everything has saved yet">
      <SheetHead title="Not everything has saved yet" line={`${what} still only on this phone. Sign out now and they are lost. Stay online for a moment and they will save.`} />
      <MainButton onClick={onClose}>Stay signed in</MainButton>
      <SecondButton onClick={onSignOut}>Sign out anyway</SecondButton>
    </Sheet>
  )
}

/* ---------- Start over and Delete account ---------- */

const icon = (raw: string) => <Line raw={raw} />
const OFFLINE = 'Needs a connection.'

/** Under the buttons: what went wrong, or that it needs a connection */
function Under({ online, error }: { online: boolean; error: string }) {
  const text = error || (online ? '' : OFFLINE)
  return text ? <QuietLine>{text}</QuietLine> : null
}

/** Start over: everything is erased, then setup again from the first question. He stays signed in. */
export function StartOverSheet({ onClose, onErase, onDownload }: {
  onClose: () => void
  /** Resolves with an error line when it failed (nothing was erased), or nothing when it worked */
  onErase: () => Promise<string | null>
  onDownload: () => void
}) {
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <Sheet onClose={onClose} label="Start over?">
      <SheetHead title="Start over?" line="All of this is erased. Then you set up your plan again, from the first question." />
      <QuietList items={[
        { icon: icon(iPlan), text: 'Your plan' },
        { icon: icon(iDays), text: 'Every day you logged' },
        { icon: icon(iScale), text: 'Weigh-ins' },
        { icon: icon(iTape), text: 'Tape checks' },
        { icon: icon(iFood), text: 'Foods you typed' },
      ]} />
      <IconLine icon={icon(iPerson)}>You stay signed in.</IconLine>
      <MainButton danger disabled={!online || busy} onClick={() => {
        setBusy(true); setError('')
        void onErase().then(e => { if (e) { setError(e); setBusy(false) } })
      }}>Erase and start over</MainButton>
      <SecondButton onClick={onClose}>Cancel</SecondButton>
      <Under online={online} error={error} />
      <QuietLink tall icon={icon(iDownload)} onClick={onDownload}>Download a copy first</QuietLink>
    </Sheet>
  )
}

/** Delete account: held for 1.5 s. A screen reader's activation asks again in words instead. */
export function DeleteSheet({ onClose, onDelete, onDownload }: {
  onClose: () => void
  onDelete: () => Promise<string | null>
  onDownload: () => void
}) {
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [asking, setAsking] = useState(false)
  const [tries, setTries] = useState(0)
  const go = () => {
    setBusy(true); setError('')
    void onDelete().then(e => { if (e) { setError(e); setBusy(false); setAsking(false); setTries(n => n + 1) } })
  }
  return (
    <Sheet onClose={onClose} label="Delete your account?">
      <SheetHead title="Delete your account?" line="All of this goes, with any feedback you sent, on every device. It can't be undone." />
      <InfoTiles items={[
        { icon: icon(iPerson), text: 'Account' },
        { icon: icon(iPlan), text: 'Plan' },
        { icon: icon(iDays), text: 'Days' },
        { icon: icon(iScale), text: 'Weight' },
        { icon: icon(iTape), text: 'Tape' },
      ]} />
      {asking ? (
        <>
          <MainButton danger disabled={!online || busy} onClick={go}>Delete my account</MainButton>
          <SecondButton onClick={() => setAsking(false)}>Keep my account</SecondButton>
        </>
      ) : (
        <>
          <HoldButton key={tries} disabled={!online || busy} onDone={go} onConfirm={() => setAsking(true)}>Hold to delete</HoldButton>
          <SecondButton onClick={onClose}>Keep my account</SecondButton>
        </>
      )}
      <Under online={online} error={error} />
      <QuietLink tall icon={icon(iDownload)} onClick={onDownload}>Download a copy first</QuietLink>
    </Sheet>
  )
}
