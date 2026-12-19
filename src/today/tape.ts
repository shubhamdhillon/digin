/*
  The tape check: at the start, then every 4 weeks, the waist and upper arm are measured and two lifts written down.

  - Who gets which part: the waist for lose, recomp and muscle; the upper arm for recomp and muscle (both only with
    a tape: waistKnown not false); two lifts for recomp and muscle, unless he said he doesn't lift. Stay fit and Eat
    better get no tape check.
  - When: the start check is due from the day after the journal's start, until it's done. Then weeks 4, 8, 12 and
    every 4 weeks after (week 1 is the week of the start), each from that week's Monday. None comes due until the
    start check has a part saved, and one less than 14 days after the start check's waist (or its first part, with
    no waist) is skipped. Only one is open at a time: until every part is saved, or the next comes due.
  - A reading is typed twice. More than 1 cm (0.5 in) apart asks for a third. Kept: the average of two, the middle
    of three. Lengths are stored in cm and shown to the nearest 0.5 cm or 0.25 in.
  - The result compares each part with the start check's (or the earliest check that has it).
  Nothing here changes Journey's verdict or the finish date.
*/
import type { Answers } from '../onboarding/answers'
import { addDays, daysBetween, minutesNow, mondayOf, type Journal, type LiftSet, type LiftsPart, type TapeCheck, type TapePart } from './log'
import { fmtKg, trendOf, weighCard } from './weight'

export type Part = 'waist' | 'arm' | 'lifts'
export type Unit = 'cm' | 'in'
export const CM_PER_IN = 2.54

/** Every 4 weeks */
export const EVERY = 4
/** A scheduled check this soon after the start check's waist is skipped */
export const MIN_GAP_DAYS = 14

/** The parts of a tape check he gets, in the sheet's order */
export function tapeParts(a: Answers, j: Journal): Part[] {
  const tape = a.waistKnown !== false
  const muscle = a.goal === 'recomp' || a.goal === 'muscle'
  const out: Part[] = []
  if (tape && (a.goal === 'lose' || muscle)) out.push('waist')
  if (tape && muscle) out.push('arm')
  if (muscle && !j.tape?.lifts?.none) out.push('lifts')
  return out
}

/* ---------- The schedule ---------- */

/** The checks in order: 'start', then the Mondays */
export function checkOrder(keys: string[]): string[] {
  return [...keys].sort((x, y) => (x === 'start' ? -1 : y === 'start' ? 1 : x < y ? -1 : x > y ? 1 : 0))
}

/** The week a check's Monday falls in (week 1 is the week of the start) */
export const weekOf = (j: Journal, monday: string) => Math.floor(daysBetween(mondayOf(j.start), monday) / 7) + 1

const savedDays = (c?: TapeCheck): string[] => (['waist', 'arm', 'lifts'] as const).flatMap(p => (c?.[p] ? [c[p]!.day] : [])).sort()

/** The parts still to do on a check */
export function missingParts(a: Answers, j: Journal, key: string): Part[] {
  const c = j.checks?.[key]
  return tapeParts(a, j).filter(p => !c?.[p])
}

export interface OpenCheck { key: string; week: number | null; missing: Part[] }

/** The scheduled check due by today, if any: the latest one past the 14 days, with the start check begun */
function dueScheduled(j: Journal, today: string): { key: string; week: number } | null {
  const start = j.checks?.start
  const days = savedDays(start)
  if (!days.length) return null
  const from = addDays(start!.waist?.day ?? days[0], MIN_GAP_DAYS)
  let found: { key: string; week: number } | null = null
  for (let week = EVERY; ; week += EVERY) {
    const monday = addDays(mondayOf(j.start), (week - 1) * 7)
    if (monday > today) break
    if (monday >= from) found = { key: monday, week }
  }
  return found
}

/** The start check is due from the first morning after setup: the later of the start and the day after joining.
    (Setup before noon starts today, so it's tomorrow; after noon the start is tomorrow, its first morning.) */
export const startDue = (j: Journal) => [j.start, addDays(j.joined, 1)].sort().pop()!

/** The next scheduled check not due yet: its Monday and week. null until the start check has a part saved. */
export function nextCheck(j: Journal, today: string): { key: string; week: number } | null {
  const days = savedDays(j.checks?.start)
  if (!days.length) return null
  const from = addDays(j.checks!.start.waist?.day ?? days[0], MIN_GAP_DAYS)
  for (let week = EVERY; ; week += EVERY) {
    const monday = addDays(mondayOf(j.start), (week - 1) * 7)
    if (monday > today && monday >= from) return { key: monday, week }
  }
}

/** The one tape check open today, with what's still to do; null when none is */
export function openCheck(a: Answers, j: Journal, today: string): OpenCheck | null {
  if (!tapeParts(a, j).length) return null
  const next = dueScheduled(j, today)
  if (next) {
    const missing = missingParts(a, j, next.key)
    return missing.length ? { ...next, missing } : null
  }
  if (today < startDue(j)) return null
  const missing = missingParts(a, j, 'start')
  return missing.length ? { key: 'start', week: null, missing } : null
}

/** "Start check", "Week 8 tape check" */
export const cardTitle = (c: { week: number | null }) => (c.week === null ? 'Start check' : `Week ${c.week} tape check`)
export const cardLine = (missing: Part[]) => (missing.length === 1 && missing[0] === 'lifts' ? 'Two lifts left.' : '2 minutes. Before breakfast.')

/** The tape sheet asks for a weight first: none saved today, and the weigh-in card would show or the newest is over 6 days old */
export function weightFirst(a: Answers, j: Journal, today: string): boolean {
  if (j.weights?.[today]) return false
  if (weighCard(j, today, a.weighIn ?? 'mon')) return true
  const newest = Object.keys(j.weights ?? {}).filter(k => k <= today).sort().pop()
  return !newest || daysBetween(newest, today) > 6
}

/** The latest check with anything saved, and its date, for Journey's "Last tape check" */
export function lastCheck(j: Journal): { key: string; day: string } | null {
  const keys = checkOrder(Object.keys(j.checks ?? {})).filter(k => savedDays(j.checks![k]).length)
  const key = keys.pop()
  return key ? { key, day: savedDays(j.checks![key]).pop()! } : null
}

/* ---------- Readings ---------- */

/** What a part's readings may be, in cm */
export const RANGE: Record<'waist' | 'arm', [number, number]> = { waist: [50, 200], arm: [15, 70] }
/** How far apart two readings may be before a third is asked for */
const APART: Record<Unit, number> = { cm: 1, in: 0.5 }
/** What he can type: one decimal in cm, two in inches (34.25). A comma works as the point. */
export const TYPING: Record<Unit, RegExp> = { cm: /^\d{0,3}([.,]\d?)?$/, in: /^\d{0,2}([.,]\d{0,2})?$/ }

/** A typed reading in his unit, as cm; null when it isn't a number in range */
export function readLength(text: string, unit: Unit, part: 'waist' | 'arm'): number | null {
  const t = text.trim().replace(',', '.')
  if (!(unit === 'cm' ? /^\d{1,3}(\.\d)?$/ : /^\d{1,2}(\.\d{1,2})?$/).test(t)) return null
  const cm = unit === 'cm' ? Number(t) : Number(t) * CM_PER_IN
  const [lo, hi] = RANGE[part]
  return cm >= lo - 1e-9 && cm <= hi + 1e-9 ? cm : null
}

/** A stored reading back in his unit, as he'd have typed it (for correcting) */
export function typedOf(cm: number, unit: Unit): string {
  const v = unit === 'cm' ? Math.round(cm * 10) / 10 : Math.round((cm / CM_PER_IN) * 100) / 100
  return String(v)
}

/** Two readings more than 1 cm (0.5 in) apart: measure once more */
export function needsThird(a: number, b: number, unit: Unit): boolean {
  const per = unit === 'cm' ? 1 : CM_PER_IN
  return Math.abs(a - b) / per > APART[unit] + 1e-9
}

/** The one kept: the average of two, the middle of three */
export function keptValue(readings: number[]): number {
  if (readings.length >= 3) return [...readings].sort((x, y) => x - y)[1]
  return (readings[0] + readings[1]) / 2
}

/** A length in his unit, to the nearest 0.5 cm or 0.25 in, as a number */
export function shown(cm: number, unit: Unit): number {
  return unit === 'cm' ? Math.round(cm * 2) / 2 : Math.round((cm / CM_PER_IN) * 4) / 4
}
const num = (n: number) => String(Math.round(n * 100) / 100)
/** "88 cm", "34.25 in" */
export const lengthText = (cm: number, unit: Unit) => `${num(shown(cm, unit))} ${unit}`
/** "1.5 cm apart. Measure once more." */
export const apartText = (a: number, b: number, unit: Unit) => `${num(Math.abs(shown(a, unit) - shown(b, unit)) || (unit === 'cm' ? 0.5 : 0.25))} ${unit} apart. Measure once more.`

/** The waist after food reads bigger: at or after 12:00, until 4 am */
export const isLate = (now = new Date()) => minutesNow(now) >= 12 * 60

/* ---------- Saving ---------- */

export function tapePart(readings: number[], day: string, late = false): TapePart {
  const p: TapePart = { readings, value: keptValue(readings), day }
  if (late) p.late = true
  return p
}

/**
 * What a save stores. A correction (a step reopened from the result) keeps when the reading was taken and its evening
 * mark. A new measurement ("Measure again", or the first time) takes today's app day and, for the waist, the evening
 * mark from the time now (late: worked out by the caller, false for the upper arm). Either way it replaces that part.
 */
export function savedPart(old: TapePart | undefined, readings: number[], today: string, late: boolean, again: boolean): TapePart {
  return old && !again ? tapePart(readings, old.day, !!old.late) : tapePart(readings, today, late)
}
/** The lifts' day, by the same rule */
export const savedDay = (old: { day: string } | undefined, today: string, again: boolean) => (old && !again ? old.day : today)

export function withPart(j: Journal, key: string, part: 'waist' | 'arm', p: TapePart): Journal
export function withPart(j: Journal, key: string, part: 'lifts', p: LiftsPart): Journal
export function withPart(j: Journal, key: string, part: Part, p: TapePart | LiftsPart): Journal {
  return { ...j, checks: { ...j.checks, [key]: { ...j.checks?.[key], [part]: p } } }
}

export function withArmSide(j: Journal, side: 'left' | 'right'): Journal {
  return { ...j, tape: { ...j.tape, arm: { side } } }
}
export function withLiftNames(j: Journal, names: [string, string] | null): Journal {
  return { ...j, tape: { ...j.tape, lifts: names ? { names } : { none: true } } }
}

/** The names he can pick from */
export const LIFT_IDEAS = ['Bench press', 'Squat', 'Deadlift', 'Overhead press', 'Rows', 'Pull-ups', 'Push-ups']
export const KG_STEP = 2.5
export const MAX_REPS = 100

/** A typed lift weight: up to 500 kg, one decimal */
export function readLiftKg(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (!/^\d{1,3}(\.\d)?$/.test(t)) return null
  const kg = Number(t)
  return kg > 0 && kg <= 500 ? kg : null
}
export function readReps(text: string): number | null {
  if (!/^\d{1,3}$/.test(text.trim())) return null
  const n = Number(text)
  return n >= 1 && n <= MAX_REPS ? n : null
}

/* ---------- The result ---------- */

/** A part's change limit in his unit: the waist from 2 cm (1 in), 3 cm (1.25 in) with an evening reading; the arm from 1 cm (0.5 in) */
export function changeLimit(part: 'waist' | 'arm', unit: Unit, late: boolean): number {
  if (part === 'arm') return unit === 'cm' ? 1 : 0.5
  return late ? (unit === 'cm' ? 3 : 1.25) : unit === 'cm' ? 2 : 1
}

/** "2 cm down", "1 cm up", "About the same". Worked out on the shown numbers, so it adds up. */
export function changeWord(from: number, to: number, unit: Unit, limit: number): { text: string; same: boolean } {
  const d = Math.round((shown(to, unit) - shown(from, unit)) * 100) / 100
  if (Math.abs(d) < limit - 1e-9) return { text: 'About the same', same: true }
  return { text: `${num(Math.abs(d))} ${unit} ${d < 0 ? 'down' : 'up'}`, same: false }
}

export type LiftMove = 'up' | 'down' | 'same'

/** One lift against its earlier set. Heavier at the same or more reps, or the same weight with 2 or more extra reps:
    up. The reverse: down. Bodyweight: 2 or more reps either way. Anything else: the same. */
export function liftMove(before: LiftSet, now: LiftSet): LiftMove {
  const dr = now.reps - before.reps
  if (before.kg === undefined || now.kg === undefined) {
    if (before.kg !== now.kg) return 'same'
    return dr >= 2 ? 'up' : dr <= -2 ? 'down' : 'same'
  }
  if (now.kg > before.kg) return dr >= 0 ? 'up' : 'same'
  if (now.kg < before.kg) return dr <= 0 ? 'down' : 'same'
  return dr >= 2 ? 'up' : dr <= -2 ? 'down' : 'same'
}

/** Both lifts together: up when one is up and none down, down when one is down and none up */
export function liftsMove(moves: LiftMove[]): LiftMove {
  const up = moves.includes('up'), down = moves.includes('down')
  return up && !down ? 'up' : down && !up ? 'down' : 'same'
}

const signed = (n: number, unit: string, plural?: string) =>
  `${n > 0 ? '+' : '−'}${num(Math.abs(n))} ${Math.abs(n) === 1 || !plural ? unit : plural}`

/** "Bench press +2.5 kg · Squat +1 rep" */
export function liftsNote(before: LiftSet[], now: LiftSet[]): string {
  return now.map(s => {
    const b = before.find(x => sameName(x.name, s.name))!
    const bits: string[] = []
    if (b.kg !== undefined && s.kg !== undefined && s.kg !== b.kg) bits.push(signed(s.kg - b.kg, 'kg'))
    if (s.reps !== b.reps) bits.push(signed(s.reps - b.reps, 'rep', 'reps'))
    return `${s.name} ${bits.length ? bits.join(', ') : 'same'}`
  }).join(' · ')
}

const sameName = (x: string, y: string) => x.trim().toLowerCase() === y.trim().toLowerCase()
export const sameLifts = (x: LiftSet[], y: LiftSet[]) =>
  x.length === y.length && x.every(s => y.some(t => sameName(s.name, t.name)))

/** "60 kg × 8", "Bodyweight × 12" */
export const setText = (s: LiftSet) => `${s.kg === undefined ? 'Bodyweight' : `${num(s.kg)} kg`} × ${s.reps}`

/** The earliest check before this one that has the part: the start check's, if it has it */
export function baseFor(j: Journal, key: string, part: Part): { key: string; check: TapeCheck } | null {
  const order = checkOrder(Object.keys(j.checks ?? {}))
  for (const k of order) {
    if (k === key) return null
    if (j.checks![k][part]) return { key: k, check: j.checks![k] }
  }
  return null
}

export interface ResultRow {
  id: Part | 'weight' | 'lift0' | 'lift1'
  label: string
  value?: string
  word?: string
  /** The word in the quiet colour: "About the same", "Held" */
  quiet?: boolean
  note?: string
}

const NOTHING = 'Nothing to compare yet. This is your starting point.'

/** The result: the start check's values only; a later check's change on each part */
export function resultRows(a: Answers, j: Journal, key: string): ResultRow[] {
  const c = j.checks?.[key] ?? {}
  const unit: Unit = a.waistUnit === 'cm' ? 'cm' : 'in'
  const rows: ResultRow[] = []
  const start = key === 'start'
  for (const part of ['waist', 'arm'] as const) {
    const now = c[part]
    if (!now) continue
    const label = part === 'waist' ? 'Waist' : 'Upper arm'
    const base = start ? null : baseFor(j, key, part)?.check[part]
    if (!base) { rows.push({ id: part, label, value: lengthText(now.value, unit), note: start ? undefined : NOTHING }); continue }
    const late = part === 'waist' && !!(base.late || now.late)
    const w = changeWord(base.value, now.value, unit, changeLimit(part, unit, late))
    rows.push({
      id: part, label, value: `${num(shown(base.value, unit))} → ${lengthText(now.value, unit)}`, word: w.text, quiet: w.same,
      note: late ? 'One of these was an evening reading.' : undefined,
    })
  }
  if (c.lifts) {
    if (start) c.lifts.sets.forEach((s, i) => rows.push({ id: i ? 'lift1' : 'lift0', label: s.name, value: setText(s) }))
    else {
      const base = baseFor(j, key, 'lifts')?.check.lifts
      if (!base) rows.push({ id: 'lifts', label: 'Lifts', note: NOTHING })
      else if (!sameLifts(base.sets, c.lifts.sets)) rows.push({ id: 'lifts', label: 'Lifts', note: 'Nothing to compare yet.' })
      else {
        const move = liftsMove(c.lifts.sets.map(s => liftMove(base.sets.find(b => sameName(b.name, s.name))!, s)))
        rows.push({
          id: 'lifts', label: 'Lifts', word: move === 'up' ? 'Up' : move === 'down' ? 'Down' : 'About the same', quiet: move === 'same',
          note: liftsNote(base.sets, c.lifts.sets),
        })
      }
    }
  }
  if (!start && a.startKg !== undefined) {
    const t = trendOf(j, a.weighIn ?? 'mon')
    if (t.weeks.length >= 3 && t.now !== null) {
      const from = Math.round(a.startKg * 10) / 10, to = Math.round(t.now * 10) / 10
      const d = Math.round((to - from) * 10) / 10
      const held = Math.abs(d) <= 1.0 + 1e-9
      rows.push({
        id: 'weight', label: 'Weight', value: `${fmtKg(from)} → ${fmtKg(to)} kg`,
        word: held ? 'Held' : `${fmtKg(Math.abs(d))} kg ${d < 0 ? 'down' : 'up'}`, quiet: held,
      })
    }
  }
  return rows
}

/** The result's title and line: "Start check" / "13 March. Your starting point.", or "Week 8 check" / "13 March to 8 May" */
export function resultHead(j: Journal, key: string, fmt: (day: string) => string): { title: string; line: string } {
  const days = savedDays(j.checks?.[key])
  const last = days[days.length - 1]
  if (key === 'start') return { title: 'Start check', line: last ? `${fmt(last)}. Your starting point.` : '' }
  const first = checkOrder(Object.keys(j.checks ?? {})).map(k => savedDays(j.checks![k])[0]).find(Boolean)
  return { title: `Week ${weekOf(j, key)} check`, line: first && last ? `${fmt(first)} to ${fmt(last)}` : '' }
}
