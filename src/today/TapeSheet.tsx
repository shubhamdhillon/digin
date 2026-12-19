/*
  The tape check sheet: one sheet, in steps. Weight (when it's due), Waist, Upper arm, Two lifts, then the Result.
  Steps that don't apply or are already saved for this check are left out; the header counts the ones shown this time.
  Each step saves on its button, so closing the sheet keeps what was saved. Built only from kit pieces.
  No earlier tape reading is shown before the result: the boxes start empty.
*/
import { useState } from 'react'
import type { Answers } from '../onboarding/answers'
import { Sheet } from './Sheet'
import {
  Chips, FieldGroup, LineField, MainButton, NumberStep, QuietLine, QuietLink, ReadingField, Readings, ResultRow, SecondButton, SheetHeader, Tags,
} from './kit'
import { useVisibleArea } from '../lib/viewport'
import type { Journal, LiftSet, TapePart } from './log'
import { fmtDate } from './score'
import { clampKg, fmtKg, lastBefore, latestWeight, MAX_KG, MIN_KG, readKg, withWeight } from './weight'
import {
  apartText, isLate, KG_STEP, LIFT_IDEAS, missingParts, needsThird, RANGE, readLength, readLiftKg, readReps, resultHead, resultRows,
  savedDay, savedPart, TYPING, typedOf, weightFirst, withArmSide, withLiftNames, withPart, type Part, type Unit,
} from './tape'

type Step = 'weight' | Part | 'result'

/** How the sheet opens: on an open check; at its lifts after a workout; or straight at a check's result */
export type TapeOpen = { from: 'check'; key: string } | { from: 'workout'; key: string } | { from: 'result'; key: string }

export function TapeSheet({ a, j, today, open, onSave, onClose }: {
  a: Answers; j: Journal; today: string; open: TapeOpen
  /** Saves a change to the journal, through Home's commit (so it's stamped and synced) */
  onSave: (change: (j: Journal) => Journal) => void
  onClose: () => void
}) {
  const key = open.key
  const [steps, setSteps] = useState<Step[]>(() => {
    if (open.from === 'result') return ['result']
    if (open.from === 'workout') return ['lifts', 'result']
    return [...(weightFirst(a, j, today) ? ['weight' as const] : []), ...missingParts(a, j, key), 'result']
  })
  const [at, setAt] = useState(0)
  /** Correcting a part from the result: its saved readings filled in */
  const [fixing, setFixing] = useState(false)
  /** "Measure again" on a reopened step: empty boxes, and it saves as a new measurement */
  const [again, setAgain] = useState(false)
  const [typing, setTyping] = useState(false)
  const area = useVisibleArea(typing)
  const step = steps[at]
  const next = () => setAt(i => Math.min(steps.length - 1, i + 1))
  const fix = (part: Part) => { setSteps([part, 'result']); setAt(0); setFixing(true); setAgain(false) }
  const done = () => { setFixing(false); setAgain(false); next() }
  const measureAgain = fixing && !again ? () => setAgain(true) : undefined

  const inputs = steps.filter(s => s !== 'result')
  const count = step !== 'result' && inputs.length > 1 ? { text: `${inputs.indexOf(step) + 1} of ${inputs.length}` } : null
  const unit: Unit = a.waistUnit === 'cm' ? 'cm' : 'in'
  const c = j.checks?.[key]

  return (
    <Sheet onClose={onClose} label="Tape check" area={area}>
      {/* The sheet sits on the keyboard while a box is being typed in (moving between boxes keeps it there) */}
      <div onFocusCapture={() => setTyping(true)}
        onBlurCapture={ev => { if (!(ev.relatedTarget instanceof HTMLInputElement)) setTyping(false) }}>
        {step === 'weight' && <WeightStep a={a} j={j} today={today} count={count}
          onSave={kg => { onSave(x => withWeight(x, today, kg)); next() }} />}
        {(step === 'waist' || step === 'arm') && (
          <LengthStep key={`${step}${fixing}${again}`} part={step} unit={unit} count={count} side={j.tape?.arm?.side}
            saved={fixing && !again ? c?.[step] : undefined} onAgain={measureAgain}
            onSide={side => onSave(x => withArmSide(x, side))}
            onLater={onClose}
            onSave={readings => {
              const p = savedPart(fixing ? c?.[step] : undefined, readings, today, step === 'waist' && isLate(), again)
              onSave(x => withPart(x, key, step, p))
              done()
            }} />
        )}
        {step === 'lifts' && (
          <LiftsStep key={`lifts${fixing}${again}`} j={j} count={count} saved={fixing && !again ? c?.lifts?.sets : undefined}
            names={fixing ? c?.lifts?.sets.map(s => s.name) : undefined} onAgain={measureAgain}
            notToday={open.from === 'workout' && !fixing ? onClose : undefined}
            onNames={names => { onSave(x => withLiftNames(x, names)); if (!names) next() }}
            onSave={sets => {
              const day = savedDay(fixing ? c?.lifts : undefined, today, again)
              onSave(x => withPart(x, key, 'lifts', { sets, day }))
              done()
            }} />
        )}
        {step === 'result' && <ResultStep a={a} j={j} checkKey={key} onFix={fix} onDone={onClose} />}
      </div>
    </Sheet>
  )
}

type Count = { text: string } | null

/* ---------- Weight: the weight sheet's control and rules ---------- */

function WeightStep({ a, j, today, count, onSave }: { a: Answers; j: Journal; today: string; count: Count; onSave: (kg: number) => void }) {
  const start = clampKg(latestWeight(j) ?? a.weight)
  const [kg, setKg] = useState<number | null>(start)
  const [shown, setShown] = useState(start)
  const last = lastBefore(j, today)
  return (
    <>
      <SheetHeader title="Weigh in first" number={count} line="Before breakfast, after the loo." />
      <NumberStep value={shown} step={0.1} min={MIN_KG} max={MAX_KG} unit="kg" label="Your weight"
        read={readKg} show={fmtKg} onChange={n => { setKg(n); if (n !== null) setShown(n) }} />
      {last && <QuietLine>{last.lastWeek ? 'Last week' : 'Last time'} {fmtKg(last.kg)} kg</QuietLine>}
      <MainButton onClick={() => { if (kg !== null) onSave(kg) }} disabled={kg === null}>Next</MainButton>
    </>
  )
}

/* ---------- Waist and upper arm ---------- */

const LENGTH = {
  waist: { title: 'Waist', tags: ['Morning', 'Before food', 'Breathe out'] },
  arm: { title: 'Upper arm', tags: ['Same arm every time', 'Tape snug, not tight'] },
}
const LABELS = ['First', 'Second', 'Third']

function LengthStep({ part, unit, count, side, saved, onSide, onLater, onSave, onAgain }: {
  part: 'waist' | 'arm'; unit: Unit; count: Count; side?: 'left' | 'right'; saved?: TapePart; onAgain?: () => void
  onSide: (s: 'left' | 'right') => void; onLater: () => void; onSave: (readings: number[]) => void
}) {
  const [texts, setTexts] = useState<string[]>(() => saved ? [0, 1, 2].map(i => (saved.readings[i] !== undefined ? typedOf(saved.readings[i], unit) : '')) : ['', '', ''])
  // The waist after food reads bigger: opened at or after 12:00, it asks first (not when correcting)
  const [anyway, setAnyway] = useState(() => part !== 'waist' || !!saved || !isLate())
  const [picked, setPicked] = useState(side)
  const r = texts.map(t => readLength(t, unit, part))
  const third = r[0] !== null && r[1] !== null && needsThird(r[0], r[1], unit)
  const want = third ? 3 : 2
  const ready = r.slice(0, want).every(x => x !== null)
  const off = texts.slice(0, want).some((t, i) => t.trim() !== '' && /\d$/.test(t) && r[i] === null && t.replace(/\D/g, '').length >= 2)
  const [lo, hi] = RANGE[part].map(cm => (unit === 'cm' ? cm : Math.round(cm / 2.54)))
  const set = (i: number, v: string) => setTexts(t => t.map((x, k) => (k === i ? v : x)))

  if (part === 'arm' && !picked) {
    return (
      <>
        <SheetHeader title="Which arm?" number={count} />
        <Chips wrap label="Which arm" items={['Left', 'Right']} on={[]}
          onPick={s => { const v = s === 'Left' ? 'left' : 'right'; setPicked(v); onSide(v) }} />
      </>
    )
  }
  const line = part === 'waist' ? 'Around your belly button' : `${picked === 'left' ? 'Left' : 'Right'} arm, flexed, at the thickest point`
  if (!anyway) {
    return (
      <>
        <SheetHeader title={LENGTH[part].title} number={count} line={line} />
        <QuietLine>After food the waist reads bigger. Tomorrow morning is the fair one.</QuietLine>
        <MainButton onClick={onLater}>Tomorrow</MainButton>
        <SecondButton onClick={() => setAnyway(true)}>Measure now anyway</SecondButton>
      </>
    )
  }
  return (
    <>
      <SheetHeader title={LENGTH[part].title} number={count} line={line} />
      <Readings>
        {LABELS.slice(0, want).map((l, i) => (
          <ReadingField key={l} label={l} unit={unit} value={texts[i]} allow={TYPING[unit]} onChange={v => set(i, v)} />
        ))}
      </Readings>
      <Tags items={LENGTH[part].tags} />
      {third && <QuietLine>{apartText(r[0]!, r[1]!, unit)}</QuietLine>}
      {off && <QuietLine>Between {lo} and {hi} {unit}.</QuietLine>}
      <MainButton disabled={!ready} onClick={() => onSave(r.slice(0, want) as number[])}>Next</MainButton>
      {onAgain && <QuietLink onClick={onAgain}>Measure again</QuietLink>}
    </>
  )
}

/* ---------- Two lifts ---------- */

const KG_TYPING = /^\d{0,3}([.,]\d?)?$/
const REPS_TYPING = /^\d{0,3}$/

function LiftsStep({ j, count, saved, names: keep, notToday, onAgain, onNames, onSave }: {
  j: Journal; count: Count; saved?: LiftSet[]; names?: string[]; notToday?: () => void; onAgain?: () => void
  onNames: (names: [string, string] | null) => void; onSave: (sets: LiftSet[]) => void
}) {
  const known = keep ?? saved?.map(s => s.name) ?? j.tape?.lifts?.names
  const [names, setNames] = useState<string[]>(known ? [...known] : ['', ''])
  const [naming, setNaming] = useState(!known)
  const [focus, setFocus] = useState(0)
  const [kg, setKg] = useState<string[]>(() => saved ? saved.map(s => (s.kg === undefined ? '' : String(s.kg))) : ['', ''])
  const [body, setBody] = useState<boolean[]>(() => saved ? saved.map(s => s.kg === undefined) : [false, false])
  const [reps, setReps] = useState<string[]>(() => saved ? saved.map(s => String(s.reps)) : ['', ''])
  const at = <T,>(list: T[], i: number, v: T) => list.map((x, k) => (k === i ? v : x))

  if (naming) {
    const clean = names.map(n => n.trim())
    const ok = clean.every(Boolean) && clean[0].toLowerCase() !== clean[1].toLowerCase()
    const ideas = LIFT_IDEAS.filter(s => !clean.some(n => n.toLowerCase() === s.toLowerCase()))
    return (
      <>
        <SheetHeader title="Pick two lifts" number={count} line="Ones you do every week" />
        <Readings>
          {[0, 1].map(i => (
            <LineField key={i} label={i ? 'Second lift' : 'First lift'} value={names[i]} onFocus={() => setFocus(i)}
              onChange={v => setNames(n => at(n, i, v))} />
          ))}
        </Readings>
        <Chips label="Lift ideas" items={ideas} onPick={s => {
          // Into the empty box, or the one last tapped
          const i = !clean[0] ? 0 : !clean[1] ? 1 : focus
          setNames(n => at(n, i, s))
          setFocus(i === 0 ? 1 : i)
        }} />
        <MainButton disabled={!ok} onClick={() => { const n = clean as [string, string]; onNames(n); setNames(n); setNaming(false) }}>Next</MainButton>
        <QuietLink onClick={() => onNames(null)}>I don't lift</QuietLink>
      </>
    )
  }
  const sets: (LiftSet | null)[] = names.map((name, i) => {
    const r = readReps(reps[i])
    const w = body[i] ? undefined : readLiftKg(kg[i])
    if (r === null || (!body[i] && w === null)) return null
    return w === undefined || w === null ? { name, reps: r } : { name, kg: w, reps: r }
  })
  return (
    <>
      <SheetHeader title="Two lifts" number={count} line="Your best set this week" />
      {names.map((name, i) => (
        <FieldGroup key={name} title={name}>
          <Readings>
            <ReadingField label="Weight" unit="kg" value={kg[i]} allow={KG_TYPING} step={KG_STEP} disabled={body[i]}
              onChange={v => setKg(k => at(k, i, v))} />
            <ReadingField label="Reps" value={reps[i]} allow={REPS_TYPING} numeric="numeric" onChange={v => setReps(k => at(k, i, v))} />
          </Readings>
          <Chips wrap label={`${name}: bodyweight`} items={['Bodyweight']} on={body[i] ? ['Bodyweight'] : []}
            onPick={() => setBody(b => at(b, i, !b[i]))} />
        </FieldGroup>
      ))}
      <MainButton disabled={sets.some(s => s === null)} onClick={() => onSave(sets as LiftSet[])}>Done</MainButton>
      {notToday && <QuietLink onClick={notToday}>Not today</QuietLink>}
      {onAgain && <QuietLink onClick={onAgain}>Measure again</QuietLink>}
    </>
  )
}

/* ---------- The result ---------- */

function ResultStep({ a, j, checkKey, onFix, onDone }: {
  a: Answers; j: Journal; checkKey: string; onFix: (p: Part) => void; onDone: () => void
}) {
  const head = resultHead(j, checkKey, fmtDate)
  const rows = resultRows(a, j, checkKey)
  return (
    <>
      <SheetHeader title={head.title} line={head.line || undefined} />
      {rows.length ? rows.map(r => (
        <ResultRow key={r.id} label={r.label} value={r.value} word={r.word} quiet={r.quiet} note={r.note}
          onClick={r.id === 'weight' ? undefined : () => onFix(r.id === 'lift0' || r.id === 'lift1' ? 'lifts' : r.id as Part)} />
      )) : <QuietLine>Nothing saved yet.</QuietLine>}
      <MainButton onClick={onDone}>Done</MainButton>
    </>
  )
}
