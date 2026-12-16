/* Every sheet Today and Journey open. Copy follows the Today spec. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Sheet, SheetButton, SheetHead } from './Sheet'
import { Art, WaterDrop } from './Art'
import { DaySquare } from './Week'
import { PICKS, SIZES, UNKNOWN_KCAL, catOf, foodName, kcalOf } from './food'
import { canRecord, handOff, readFood, ReadFoodError, saveVoice, startRecording, type FoodInput, type FoodRead, type Recording } from '../lib/readFood'
import { fmtTime, MEAL_COLOR, shortName } from './plan'
import Stepper from '../components/inputs/Stepper'
import { addDays, type FoodCat, type FoodNote, type Size } from './log'
import {
  coachNote, dayLine, dayName, dayTitle, evalDay, evalWeek, fmtDate, lower, projectToday, relDay, wayBack,
  type Ctx, type DayEval,
} from './score'

/* ---------- Day sheet ---------- */

function rowsFor(ctx: Ctx, e: DayEval) {
  const rows: { icon: React.ReactNode; name: string; value: string; tone?: 'warm' | 'dim' | 'lav' }[] = []
  const open = e.state === 'open'
  const future = e.state === 'future'
  for (const m of e.plan.meals) {
    const l = e.log.meals[m.id]
    const icon = <Art name={l?.status === 'swap' && l.cat ? catOf(l.cat).icon : m.icon} color={l?.status === 'swap' && l.cat ? catOf(l.cat).color : MEAL_COLOR[m.icon]} size={22} muted={l?.status === 'skip'} />
    if (future) rows.push({ icon, name: shortName(m.name), value: fmtTime(m.time), tone: 'dim' })
    else if (l?.status === 'done') rows.push({ icon, name: shortName(m.name), value: 'On plan' })
    else if (l?.status === 'swap') rows.push({ icon, name: shortName(m.name), value: l.pending?.stuck ? 'Needs a fix' : `${foodName(l)} instead`, tone: 'warm' })
    else if (l?.status === 'skip') rows.push({ icon, name: shortName(m.name), value: 'Skipped', tone: 'dim' })
    else if (open) rows.push({ icon, name: shortName(m.name), value: ctx.now > m.time + 90 ? `Was at ${fmtTime(m.time)}` : fmtTime(m.time), tone: 'dim' })
    else rows.push({ icon, name: shortName(m.name), value: 'Not logged', tone: 'dim' })
  }
  const w = e.log.workout
  if (e.plan.workout) {
    const icon = <Art name="barbell" color="#F2552C" size={22} muted={w?.status === 'skip' || w?.status === 'excused'} />
    const value = future ? fmtTime(e.plan.workout.time)
      : w?.status === 'done' ? 'Done'
      : w?.status === 'excused' ? 'Not feeling well'
      : e.madeUpLater ? 'Made up later'
      : w?.status === 'skip' || !open ? 'Skipped'
      : fmtTime(e.plan.workout.time)
    rows.push({ icon, name: e.plan.workout.name, value, tone: value === 'Skipped' ? 'warm' : value === 'Done' || value === 'Made up later' ? undefined : 'dim' })
  } else if (w?.status === 'done') {
    rows.push({ icon: <Art name="barbell" color="#F2552C" size={22} />, name: w.makeupFor ? `Make-up for ${dayName(w.makeupFor)}` : 'Extra session', value: 'Done' })
  } else {
    rows.push({ icon: <Art name="zzz" color="#9C88FF" size={22} />, name: 'Rest day', value: 'No gym' , tone: 'dim' })
  }
  for (const x of e.log.extras) {
    const c = catOf(x.cat)
    rows.push({ icon: <Art name={c.icon} color={c.color} size={22} />, name: foodName(x), value: 'Extra', tone: 'warm' })
  }
  for (const wk of e.log.walks) rows.push({ icon: <Art name="sneaker-move" color="#1AB18E" size={22} />, name: 'Walk', value: `${wk.min} min` })
  return rows
}

export function DaySheet({ ctx, dayKey, onClose, onWalk, onFill }: { ctx: Ctx; dayKey: string; onClose: () => void; onWalk: () => void; onFill: () => void }) {
  const e = evalDay(ctx, dayKey)
  const recent = dayKey === ctx.today || dayKey === addDays(ctx.today, -1)
  const lostNow = e.state === 'open' ? Math.max(0, 1 - projectToday(ctx)) : e.lost
  const back = recent && e.state !== 'none' && e.state !== 'future' ? wayBack(ctx, lostNow) : null
  const note = e.state === 'future' ? null : coachNote(ctx, e)
  const date = dayKey === ctx.today ? 'Today' : dayKey === addDays(ctx.today, -1) ? `Yesterday, ${fmtDate(dayKey)}` : `${dayName(dayKey)}, ${fmtDate(dayKey)}`
  return (
    <Sheet onClose={onClose} label={dayTitle(e)}>
      <div className="ds-top">
        <DaySquare e={e} size="lg" today={dayKey === ctx.today} />
        <div>
          <p className="ds-top__date">{date}</p>
          <h2 className="ds-top__title">{dayTitle(e)}</h2>
        </div>
      </div>
      <p className="ds-line">{dayLine(ctx, e)}</p>
      {e.state !== 'none' && (
        <div className="ds-rows">
          {rowsFor(ctx, e).map((r, i) => (
            <div className="ds-row" key={i}>{r.icon}<b>{r.name}</b><span className={r.tone ? `is-${r.tone}` : ''}>{r.value}</span></div>
          ))}
        </div>
      )}
      {back && (
        <p className="ds-back">
          {back.kind === 'walk'
            ? `A ${back.min} min walk ${back.slot} covers it.`
            : back.kind === 'two'
              ? `A ${back.min} min walk today and another tomorrow covers it.`
              : `Walk ${back.min} min a day this week to win back a day.`}
        </p>
      )}
      {note && <p className="ds-note">{note}</p>}
      {e.state === 'none' && dayKey === addDays(ctx.today, -1) && (
        <>
          <p className="ds-back">Remember what you ate?</p>
          <SheetButton kind="main" onClick={onFill}>Fill it in</SheetButton>
        </>
      )}
      {back && <SheetButton kind="main" onClick={onWalk}>Log a walk</SheetButton>}
    </Sheet>
  )
}

/* ---------- Week sheet ---------- */

export function WeekSheet({ ctx, monday, onClose, onDay }: { ctx: Ctx; monday: string; onClose: () => void; onDay: (key: string) => void }) {
  const w = evalWeek(ctx, monday)
  const short = (e: DayEval) =>
    e.state === 'future' ? (e.rest ? 'Rest day' : e.plan.workout?.name ?? '')
    : e.state === 'open' ? 'Today'
    : e.state === 'before' ? 'Before you started'
    : e.state === 'none' ? 'Nothing logged'
    : dayTitle(e)
  const sunday = addDays(monday, 6)
  const lostRounded = Math.round(w.lost)
  const left = Math.max(0, w.target - w.good)
  const muscleNote = w.workoutsPlanned > 0 && (w.closed
    ? w.workoutsDone < Math.min(ctx.coach.workoutsMin, w.workoutsPlanned)
    : w.workoutsDone + w.days.filter(d => d.key >= ctx.today && !d.rest).length < Math.min(ctx.coach.workoutsMin, w.workoutsPlanned))
  return (
    <Sheet onClose={onClose} label={`Week ${w.index}`} tall>
      <div className="ws-head">
        <p className="ds-top__date">{fmtDate(monday)} to {fmtDate(sunday)}</p>
        <h2 className="ds-top__title">Week {w.index}</h2>
        <p className="ds-line">{w.good} good {w.good === 1 ? 'day' : 'days'}, {w.workoutsDone} of {w.workoutsPlanned} workouts</p>
      </div>
      <div className="ds-rows">
        {w.days.map(e => {
          const can = e.state !== 'future' && e.state !== 'before'
          return (
            <button className="ws-row" key={e.key} disabled={!can} onClick={() => can && onDay(e.key)}>
              <DaySquare e={e} size="sm" today={e.key === ctx.today} />
              <b>{dayName(e.key)}</b>
              <span className={e.state === 'off' ? 'is-warm' : e.state === 'open' ? 'is-lav' : e.state === 'future' || e.state === 'before' || e.state === 'none' ? 'is-dim' : ''}>{short(e)}</span>
            </button>
          )
        })}
      </div>
      <p className="ds-back">
        {w.closed
          ? (lostRounded <= 0 ? 'Nothing lost this week.' : `This week cost about ${lostRounded} ${lostRounded === 1 ? 'day' : 'days'}.`)
          : left > 0 ? `${left} more good ${left === 1 ? 'day' : 'days'} keeps this week.` : 'This week is kept. The rest is a bonus.'}
      </p>
      {muscleNote && <p className="ds-note">Fewer workouts means more of what you lose is muscle.</p>}
    </Sheet>
  )
}

/* ---------- Meal options (hold) ---------- */

export function MealSheet({ ctx, dayKey, mealId, onClose, onAte, onUnmark, onElse, onSkip }: {
  ctx: Ctx; dayKey: string; mealId: string; onClose: () => void; onAte: () => void; onUnmark: () => void; onElse: () => void; onSkip: () => void
}) {
  const e = evalDay(ctx, dayKey)
  const m = e.plan.meals.find(x => x.id === mealId)
  if (!m) return null
  const l = e.log.meals[mealId]
  const line = l?.status === 'done' ? `Eaten at ${fmtTime(l.at % 1440)}`
    : l?.status === 'swap' && l.pending?.stuck ? "Couldn't make that out. Tell us again."
    : l?.status === 'swap' && l.pending ? 'Working out the calories'
    : l?.status === 'swap' ? `Had ${l.name ? l.name.toLowerCase() : catOf(l.cat ?? 'other').short} instead`
    : l?.status === 'skip' ? 'Skipped'
    : `Planned for ${fmtTime(m.time)}`
  return (
    <Sheet onClose={onClose} label={m.name}>
      <SheetHead icon={<Art name={m.icon} color={MEAL_COLOR[m.icon]} size={40} />} title={m.name} line={line} />
      {(m.dish || m.portions) && (
        <div className="ms-dish">
          <b>{m.dish || m.portions}</b>
          {m.portions && m.portions.replace(/ · /g, ', ') !== m.dish && <span>{m.portions}</span>}
        </div>
      )}
      {l?.status !== 'done' && <SheetButton kind="main" onClick={onAte}>I ate this</SheetButton>}
      {l?.status === 'done' && <SheetButton kind="main" onClick={onUnmark}>Not eaten yet</SheetButton>}
      <SheetButton onClick={onElse}>I had something else</SheetButton>
      {l?.status !== 'skip' && <SheetButton kind="quiet" onClick={onSkip}>I skipped it</SheetButton>}
      {l?.status === 'skip' && <SheetButton kind="quiet" onClick={onUnmark}>Not skipped after all</SheetButton>}
    </Sheet>
  )
}

/* ---------- Workout options (hold) ---------- */

export function WorkoutSheet({ ctx, dayKey, onClose, onDone, onSkip, onExcuse, onUndo }: {
  ctx: Ctx; dayKey: string; onClose: () => void; onDone: () => void; onSkip: () => void; onExcuse: () => void; onUndo: () => void
}) {
  const e = evalDay(ctx, dayKey)
  const w = e.log.workout
  const name = e.plan.workout?.name ?? 'Workout'
  if (w?.status === 'done' || w?.status === 'skip' || w?.status === 'excused') {
    return (
      <Sheet onClose={onClose} label={name}>
        <SheetHead icon={<Art name="barbell" color="#F2552C" size={40} />} title={name}
          line={w.status === 'done' ? 'Marked as done.' : w.status === 'skip' ? 'Marked as skipped.' : 'Marked as not feeling well.'} />
        <SheetButton kind="main" onClick={onUndo}>{w.status === 'done' ? 'Not done yet' : 'Undo that'}</SheetButton>
        <SheetButton kind="quiet" onClick={onClose}>Cancel</SheetButton>
      </Sheet>
    )
  }
  return (
    <Sheet onClose={onClose} label={name}>
      <SheetHead icon={<Art name="barbell" color="#F2552C" size={40} />} title={name}
        line={e.plan.workout ? `Planned for ${fmtTime(e.plan.workout.time)}` : 'An extra session'} />
      {e.plan.workout?.moves && (
        <div className="ds-rows ws-moves">
          {e.plan.workout.moves.map((m, i) => {
            const [what, how] = m.split(/,\s*(?=\d)/)
            return <div key={i} className="ds-row"><b>{what}</b>{how && <span>{how}</span>}</div>
          })}
        </div>
      )}
      <SheetButton kind="main" onClick={onDone}>I trained</SheetButton>
      <SheetButton onClick={onSkip}>Skip it today</SheetButton>
      <SheetButton kind="quiet" onClick={onExcuse}>I'm not feeling well</SheetButton>
    </Sheet>
  )
}

/* ---------- Rest day: train anyway? ---------- */

export function RestSheet({ owed, onClose, onYes }: { owed: { key: string; name: string } | null; onClose: () => void; onYes: () => void }) {
  return (
    <Sheet onClose={onClose} label={owed ? 'Up for a workout?' : 'Feel like training?'}>
      <SheetHead
        icon={<Art name="zzz" color="#9C88FF" size={40} />}
        title={owed ? 'Up for a workout?' : 'Feel like training?'}
        line={owed ? `You skipped ${owed.name} on ${dayName(owed.key)}. Today works for it too.` : 'It\'s a rest day. An extra session still counts.'}
      />
      <SheetButton kind="main" onClick={onYes}>Yes, train today</SheetButton>
      <SheetButton onClick={onClose}>No, I'll rest</SheetButton>
    </Sheet>
  )
}

/* ---------- Water (hold) ---------- */

export function WaterSheet({ n, goal, word, onClose, onRemove }: { n: number; goal: number; word: [string, string]; onClose: () => void; onRemove: () => void }) {
  return (
    <Sheet onClose={onClose} label="Water">
      <SheetHead icon={<WaterDrop level={n / goal} size={40} />} title="Water" line={`${n} of ${goal} ${goal === 1 ? word[0] : word[1]} so far.`} />
      {n > 0 && <SheetButton kind="main" onClick={onRemove}>Remove one {word[0]}</SheetButton>}
      <SheetButton kind="quiet" onClick={onClose}>Cancel</SheetButton>
    </Sheet>
  )
}

/* ---------- Walk ---------- */

export function WalkSheet({ ctx, dayKey, onClose, onLog }: { ctx: Ctx; dayKey: string; onClose: () => void; onLog: (min: number) => void }) {
  return (
    <Sheet onClose={onClose} label="How long did you walk?">
      <SheetHead icon={<Art name="sneaker-move" color="#1AB18E" size={40} />} title="How long did you walk?" line={`${relDay(ctx, dayKey)}, at a brisk pace.`} />
      <div className="choice-grid">
        {[10, 15, 20, 30].map(m => <button key={m} className="choice" onClick={() => onLog(m)}>{m} min</button>)}
      </div>
    </Sheet>
  )
}

/* ---------- Food: type it or say it ---------- */

/** What gets logged: an estimate from the reader, or a quick pick when it can't be reached. */
export interface FoodEntry extends FoodNote { cat: FoodCat; kcal: number; size?: Size }

const MAX_TALK = 30   // seconds
// The longest he ever watches the spinner when logging. After that it's saved and finished in the background.
const WAIT_TEXT = 6000
const WAIT_VOICE = 9000

/** What eating this now would cost today, in the same words everywhere. */
function askVerdict(ctx: Ctx, kcal: number): { cost: number; line: string } {
  const e = evalDay(ctx, ctx.today)
  const remaining = e.plan.meals.filter(m => !e.log.meals[m.id]).reduce((s, m) => s + m.kcal, 0)
  const projected = e.eaten + remaining
  const before = Math.max(0, projected - ctx.coach.target)
  const after = Math.max(0, projected + kcal - ctx.coach.target)
  const cost = (after - before) / ctx.coach.unit
  const line = cost < 0.1 ? 'That fits today.'
    : cost < 0.35 ? 'That would cost a little.'
    : cost < 0.65 ? 'That would cost about half a day.'
    : cost < 1.5 ? 'That would cost about a day.'
    : `That would cost about ${Math.round(cost)} days.`
  return { cost, line }
}

/** Food he's had before, newest first, so a repeat is one tap and needs no checking. */
function recentFoods(ctx: Ctx, max = 4): FoodEntry[] {
  const out: FoodEntry[] = []
  const seen = new Set<string>()
  for (const key of Object.keys(ctx.j.days).sort().reverse().slice(0, 21)) {
    const d = ctx.j.days[key]
    const notes: (FoodEntry & { at: number })[] = [
      ...d.extras.map(x => ({ ...x })),
      ...Object.values(d.meals).filter(m => m.status === 'swap' && m.cat && m.kcal !== undefined).map(m => ({ cat: m.cat!, kcal: m.kcal!, name: m.name, text: m.text, items: m.items, at: m.at })),
    ].sort((a, b) => b.at - a.at)
    for (const n of notes) {
      if (!n.name || seen.has(n.name.toLowerCase())) continue
      seen.add(n.name.toLowerCase())
      out.push({ cat: n.cat, kcal: n.kcal, name: n.name, text: n.text, items: n.items })
      if (out.length >= max) return out
    }
  }
  return out
}

const about = (kcal: number) => `About ${(Math.round(kcal / 10) * 10).toLocaleString('en-IN')} calories`

export function FoodSheet({ ctx, mode, title, start, onClose, onPick }: {
  ctx: Ctx; mode: 'swap' | 'extra' | 'ask'; title?: string; start?: string; onClose: () => void; onPick: (f: FoodEntry) => void
}) {
  type Stage = 'write' | 'listen' | 'reading' | 'result' | 'size'
  const [stage, setStage] = useState<Stage>('write')
  const [text, setText] = useState(start ?? '')
  const [note, setNote] = useState('')
  const [picks, setPicks] = useState(false)          // the reader couldn't be reached: offer quick picks
  const [entry, setEntry] = useState<FoodEntry | null>(null)
  const [read, setRead] = useState<FoodRead | null>(null)
  const [spoken, setSpoken] = useState(false)
  const [cat, setCat] = useState<FoodCat | null>(null)
  const [secs, setSecs] = useState(0)
  const [retry, setRetry] = useState(false)          // the last check failed: one tap sends the same thing again
  const [canPick, setCanPick] = useState(false)      // asking failed: the quick picks are on offer
  const [slow, setSlow] = useState(false)
  const rec = useRef<Recording | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const last = useRef<FoodInput | null>(null)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const heading = title ?? (mode === 'ask' ? 'Can I eat this?' : 'What did you have?')
  const recent = useMemo(() => recentFoods(ctx), [ctx])
  const hint = mode === 'ask' ? 'Say what and how much.' : 'Type it or say it, with how much.'
  const example = mode === 'ask' ? 'Like 2 gulab jamuns' : 'Like 2 rotis, dal and a bowl of curd'

  useEffect(() => () => rec.current?.cancel(), [])
  useEffect(() => {
    if (stage !== 'listen') return
    const t = window.setInterval(() => setSecs(n => n + 1), 1000)
    return () => window.clearInterval(t)
  }, [stage])
  useEffect(() => { if (stage === 'listen' && secs >= MAX_TALK) void stopTalking() })   // a long ramble stops by itself

  /** Logging never dead-ends. His words are saved now and the calories follow by themselves (see useFoodQueue). */
  async function saveForLater(input: FoodInput, running?: Promise<FoodRead>, err?: ReadFoodError) {
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    const voice = 'audio' in input
    if (voice) {
      try { await saveVoice(id, input.audio) }
      catch { if (alive.current) { setNote("Couldn't keep that recording. Try again, or type it."); setRetry(true); setStage('write') } return }
    }
    if (!alive.current) return
    if (running) handOff(id, running)
    // A failed first try counts as attempt one; a refused one (400/402) is never retried, so it goes straight to the fix card
    const tries = err && err.kind !== 'offline' ? 1 : 0
    const refused = err?.kind === 'rejected'
    onPick({
      cat: 'other', kcal: refused ? UNKNOWN_KCAL : 0, ...(voice ? {} : { text: input.text }),
      pending: { id, since: Date.now(), ...(voice ? { voice: true } : {}), ...(tries ? { tries } : {}), ...(refused ? { stuck: true, failed: true } : {}) },
    })
  }

  async function check(input: FoodInput) {
    last.current = input
    setStage('reading'); setNote(''); setRetry(false); setSlow(false); setPicks(false); setCanPick(false)
    const running = readFood(input)
    const settled = running.then(r => ({ r }), (e: unknown) => ({ e }))
    let out: { r: FoodRead } | { e: unknown }
    if (mode === 'ask') {
      // Asking needs the answer now, so this one waits, and says so when it's slow
      const t = window.setTimeout(() => setSlow(true), 5000)
      out = await settled
      window.clearTimeout(t)
    } else {
      // Logging never keeps him watching a spinner: past a few seconds it's saved and finished in the background
      const first = await Promise.race([settled, new Promise<null>(res => window.setTimeout(() => res(null), 'audio' in input ? WAIT_VOICE : WAIT_TEXT))])
      if (!alive.current) return
      if (!first) { await saveForLater(input, running); return }
      out = first
    }
    if (!alive.current) return
    setSlow(false)
    if ('e' in out) {
      const err = out.e instanceof ReadFoodError ? out.e : new ReadFoodError('failed')
      if (err.kind === 'too-long') { setNote('That was a long one. Say it in a few words.'); setStage('write'); return }
      if (mode !== 'ask') { await saveForLater(input, undefined, err); return }
      // Trying again is the easy way out. The quick picks stay one tap away, and come up by themselves only when offline.
      setNote(err.kind === 'offline' ? "You're offline. Pick the closest one for now." : "Couldn't check that just now.")
      setRetry(err.kind !== 'offline'); setPicks(err.kind === 'offline'); setCanPick(true); setStage('write')
      return
    }
    const r = out.r
    if (r.notFood) {
      if (r.heard) setText(r.heard)
      setNote("That doesn't sound like food. Try again with what you had.")
      setStage('write'); return
    }
    setRead(r)
    setEntry({ cat: r.cat, kcal: r.kcal, name: r.name, text: r.heard ?? ('text' in input ? input.text : undefined), items: r.items.map(i => ({ name: i.name, kcal: i.kcal })) })
    if (r.heard && !('text' in input)) setText(r.heard)
    setStage('result')
  }

  async function startTalking() {
    setNote(''); setRetry(false)
    try {
      rec.current = await startRecording()
      setSecs(0); setSpoken(true); setStage('listen')
    } catch {
      setNote("Couldn't use the mic. Type it instead, or allow the mic in Settings.")
    }
  }
  async function stopTalking() {
    const r = rec.current
    if (!r) return
    rec.current = null
    setStage('reading')
    let audio: { data: string; mimeType: string }
    try { audio = await r.stop() }
    catch { setNote("Couldn't hear that. Try again, or type it."); setStage('write'); return }
    await check({ audio })
  }
  function cancelTalking() { rec.current?.cancel(); rec.current = null; setStage('write') }

  /* Picked from the quick picks, then a size */
  function picked(c: FoodCat, size: Size) {
    const f: FoodEntry = { cat: c, size, kcal: kcalOf(c, size) }
    if (mode === 'ask') { setRead(null); setEntry(f); setStage('result') }
    else onPick(f)
  }

  if (stage === 'size' && cat) {
    const c = catOf(cat)
    return (
      <Sheet onClose={onClose} label="How much?">
        <SheetHead icon={<Art name={c.icon} color={c.color} size={40} />} title="How much?" line={c.examples} />
        <div className="choice-list">
          {SIZES.map(s => <button key={s.id} className="choice choice--row" onClick={() => picked(cat, s.id)}>{s.label}</button>)}
        </div>
        <SheetButton kind="quiet" onClick={() => setStage('write')}>Back</SheetButton>
      </Sheet>
    )
  }

  if (stage === 'result' && entry) {
    const c = catOf(entry.cat)
    const name = entry.name ?? c.label
    const items = entry.items ?? []
    const again = () => setStage('write')   // the box comes back focused, so the keyboard comes up straight away
    if (mode === 'ask') {
      const v = askVerdict(ctx, entry.kcal)
      const lighter = read?.lighter || (read ? '' : c.swap)
      return (
        <Sheet onClose={onClose} label="Can I eat this?">
          <SheetHead icon={<Art name={c.icon} color={c.color} size={44} />} title={v.line} line={`${name}, ${about(entry.kcal).toLowerCase()}.`} />
          {items.length > 1 && <FoodItems items={items} />}
          {v.cost >= 0.1 && lighter && <p className="fs-lighter">{lighter}</p>}
          {/* When it fits, eating it is the easy choice. When it costs, skipping is. */}
          {v.cost < 0.1 ? (
            <>
              <SheetButton kind="main" onClick={() => onPick(entry)}>I'll eat it</SheetButton>
              <SheetButton onClick={onClose}>I'll skip it</SheetButton>
            </>
          ) : (
            <>
              <SheetButton kind="main" onClick={onClose}>I'll skip it</SheetButton>
              <SheetButton onClick={() => onPick(entry)}>I'll eat it</SheetButton>
            </>
          )}
          {read && <SheetButton kind="quiet" onClick={again}>Change it</SheetButton>}
        </Sheet>
      )
    }
    return (
      <Sheet onClose={onClose} label={name}>
        <SheetHead icon={<Art name={c.icon} color={c.color} size={44} />} title={name} line={`${about(entry.kcal)}.`} />
        {spoken && entry.text && <p className="fs-heard">“{entry.text}”</p>}
        {items.length > 1 && <FoodItems items={items} />}
        <SheetButton kind="main" onClick={() => onPick(entry)}>Add it</SheetButton>
        <SheetButton kind="quiet" onClick={again}>Change it</SheetButton>
      </Sheet>
    )
  }

  const listening = stage === 'listen'
  const busy = stage === 'reading'
  return (
    <Sheet onClose={onClose} label={heading} tall={picks}>
      <SheetHead title={heading} line={hint} />
      <div className={`fs-box ${listening ? 'is-listening' : ''} ${busy ? 'is-busy' : ''}`}>
        {listening ? (
          <div className="fs-listen" aria-live="polite">
            <span className="fs-listen__dot" />
            <b>Listening</b>
            <span className="fs-listen__time">0:{String(secs).padStart(2, '0')}</span>
          </div>
        ) : (
          <textarea ref={box} className="fs-text" rows={3} value={text} placeholder={example} autoFocus={!picks}
            disabled={busy} enterKeyHint="done" aria-label={heading}
            onChange={e => { setText(e.target.value); if (note) setNote(''); setRetry(false) }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (text.trim()) void check({ text: text.trim() }) } }} />
        )}
        {canRecord() && !busy && (
          <button type="button" className={`fs-mic ${listening ? 'is-on' : ''}`} aria-label={listening ? 'Stop and check' : 'Say it'}
            onClick={() => (listening ? void stopTalking() : void startTalking())}>
            {listening ? <span className="fs-mic__stop" /> : <MicIcon />}
          </button>
        )}
      </div>
      {note && <p className="fs-note">{note}</p>}
      {slow && busy && <p className="fs-note fs-note--quiet">Taking a little longer than usual.</p>}
      {!note && !listening && !busy && !text && recent.length > 0 && (
        <div className="fs-recent">
          <span>Recent</span>
          {recent.map(f => (
            <button key={f.name} type="button" className="fs-chip" onClick={() => { setRead(null); setSpoken(false); setEntry(f); setStage('result') }}>
              <Art name={catOf(f.cat).icon} color={catOf(f.cat).color} size={18} plain />{f.name}
            </button>
          ))}
        </div>
      )}
      {listening ? (
        <>
          <SheetButton kind="main" onClick={() => void stopTalking()}>Done</SheetButton>
          <SheetButton kind="quiet" onClick={cancelTalking}>Cancel</SheetButton>
        </>
      ) : (
        <button className={`sheet-btn sheet-btn--main ${busy ? 'is-busy' : ''}`} disabled={busy || (!text.trim() && !(retry && last.current))}
          onClick={() => void check(retry && last.current ? last.current : { text: text.trim() })}>
          {busy ? 'Checking' : retry ? 'Try again' : 'Check it'}
        </button>
      )}
      {canPick && !picks && !listening && !busy && (
        <SheetButton kind="quiet" onClick={() => setPicks(true)}>Pick the closest instead</SheetButton>
      )}
      {picks && !listening && !busy && (
        <div className="cat-grid fs-picks">
          {PICKS.map(c => (
            <button key={c.id} className="cat" onClick={() => { setCat(c.id); setStage('size') }}>
              <Art name={c.icon} color={c.color} size={30} />
              <b>{c.label}</b>
              <span>{c.examples}</span>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  )
}

function FoodItems({ items }: { items: { name: string; kcal: number }[] }) {
  return (
    <div className="ds-rows fs-items">
      {items.map((i, k) => (
        <div key={k} className="ds-row"><b>{i.name}</b><span>{i.kcal.toLocaleString('en-IN')}</span></div>
      ))}
    </div>
  )
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <rect x="8.5" y="2.5" width="7" height="12" rx="3.5" fill="currentColor" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

/* ---------- Plus ---------- */

export function PlusSheet({ onClose, onExtra, onAsk }: { onClose: () => void; onExtra: () => void; onAsk: () => void }) {
  return (
    <Sheet onClose={onClose} label="Add">
      <div className="plus-rows">
        <button className="plus-row" onClick={onAsk}>
          <Art name="pizza" color="#F2643A" size={30} />
          <span><b>Can I eat this?</b><em>See what it costs before you eat.</em></span>
        </button>
        <button className="plus-row" onClick={onExtra}>
          <Art name="cookie" color="#C98A4E" size={30} />
          <span><b>Something extra</b><em>Food on top of your meals.</em></span>
        </button>
      </div>
    </Sheet>
  )
}

/* ---------- The night question ---------- */

export function NightSheet({ ctx, dayKey, mealId, onClose, onAte, onElse, onSkip, onLater, onTrained, onSkipWorkout, onUnwell }: {
  ctx: Ctx; dayKey: string; mealId?: string; onClose: () => void; onAte: () => void; onElse: () => void; onSkip: () => void; onLater: () => void
  onTrained: () => void; onSkipWorkout: () => void; onUnwell: () => void
}) {
  const e = evalDay(ctx, dayKey)
  const last = dayKey !== ctx.today
  if (!mealId) {
    const name = e.plan.workout?.name ?? 'Workout'
    return (
      <Sheet onClose={onClose} label="Did you train?">
        <SheetHead icon={<Art name="barbell" color="#F2552C" size={40} />} title={last ? 'Did you train yesterday?' : 'Did you train today?'} line={`${name} was planned.`} />
        <SheetButton kind="main" onClick={onTrained}>Yes, I did</SheetButton>
        <SheetButton onClick={onSkipWorkout}>I skipped it</SheetButton>
        <SheetButton onClick={onUnwell}>I wasn't feeling well</SheetButton>
        <SheetButton kind="quiet" onClick={onLater}>Not now</SheetButton>
      </Sheet>
    )
  }
  const m = e.plan.meals.find(x => x.id === mealId)
  if (!m) return null
  const left = e.plan.meals.filter(x => !e.log.meals[x.id]).length
  return (
    <Sheet onClose={onClose} label={`Did you have ${lower(m.name)}?`}>
      <SheetHead icon={<Art name={m.icon} color={MEAL_COLOR[m.icon]} size={40} />}
        title={last ? `Did you have ${lower(m.name)} last night?` : `Did you have ${lower(m.name)}?`}
        line={last ? 'Yesterday closes once you answer.' : left <= 1 ? 'It\'s the last thing left today.' : `Planned for ${fmtTime(m.time)}.`} />
      <SheetButton kind="main" onClick={onAte}>Yes, as planned</SheetButton>
      <SheetButton onClick={onElse}>I had something else</SheetButton>
      <SheetButton onClick={onSkip}>I skipped it</SheetButton>
      <SheetButton kind="quiet" onClick={onLater}>Not now</SheetButton>
    </Sheet>
  )
}

/* ---------- Food the reader couldn't finish ---------- */

/** failed: the reader kept failing, so Retry is offered (when the words or recording are here).
    Otherwise it couldn't make out the food, so he says it again. Either way he can enter the calories. */
export function FixFoodSheet({ icon, label, note, canRetry, onClose, onRetry, onAgain, onKcal, onRemove }: {
  icon: React.ReactNode; label: string; note: FoodNote; canRetry: boolean
  onClose: () => void; onRetry: () => void; onAgain: () => void; onKcal: () => void; onRemove: () => void
}) {
  const failed = !!note.pending?.failed
  const words = note.text?.trim() ? `You wrote “${note.text.trim()}”.`
    : canRetry ? 'From your voice note.' : 'The voice note is on the phone you recorded it on.'
  return (
    <Sheet onClose={onClose} label={label}>
      <SheetHead icon={icon} title={failed ? "Couldn't work out calories" : "Couldn't make this out"} line={words} />
      {failed && canRetry && <SheetButton kind="main" onClick={onRetry}>Retry</SheetButton>}
      {!failed && <SheetButton kind="main" onClick={onAgain}>Tell us again</SheetButton>}
      <SheetButton kind={failed && !canRetry ? 'main' : 'second'} onClick={onKcal}>Enter calories myself</SheetButton>
      <SheetButton kind="quiet" onClick={onRemove}>Remove it</SheetButton>
    </Sheet>
  )
}

/** He knows the number: the reader isn't needed. */
export function KcalSheet({ name, onClose, onSave }: { name: string; onClose: () => void; onSave: (kcal: number) => void }) {
  const [kcal, setKcal] = useState(UNKNOWN_KCAL)
  return (
    <Sheet onClose={onClose} label="Enter calories">
      <SheetHead title="How many calories?" line={`For ${name}. Your best guess is fine.`} />
      <div className="kcal-entry"><Stepper value={kcal} onChange={setKcal} step={50} min={0} max={3000} unit="cal" /></div>
      <SheetButton kind="main" onClick={() => onSave(Math.max(0, Math.min(3000, kcal)))}>Save</SheetButton>
      <SheetButton kind="quiet" onClick={onClose}>Cancel</SheetButton>
    </Sheet>
  )
}
