import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import BackButton from '../components/BackButton'
import { navigate, useSwipeNav } from '../lib/swipeNav'
import { OptionRows, toggle, type Option } from '../components/inputs/Options'
import Wheel, { range } from '../components/inputs/Wheel'
import { PlanReading, PlanUpload } from '../components/PlanUpload'
import PlanResult from '../components/PlanResult'
import { MakeAgain, PlanMaking } from '../components/PlanMake'
import { I } from '../components/icons'
import {
  loadAnswers, saveAnswers, type Answers, type Diet, type Experience, type Goal, type Health, type Sex, type Steps, type Workday,
} from '../onboarding/answers'
import { checkPlan, headline } from '../onboarding/planCheck'
import { bmr, burnOf } from '../onboarding/plan'
import PlanCheck from '../components/PlanCheck'
import { FinishLines } from '../today/kit'
import { finishOf, paceOptions, paceTiles, pickedPace } from '../onboarding/finish'
import { todayKey } from '../today/log'

/* The waist drawing (src/assets/setup/waist.webp). Read this way so the build still works before the file is added. */
const waistArt = Object.values(import.meta.glob<string>('../assets/setup/waist.webp', { eager: true, import: 'default' }))[0]

/* Setup questions for a journey. One question per screen, answers kept on the phone,
   the progress bar split into four parts: Your goal, Your day, About you, Your plan.
   People bring their own plan, or the app makes one from their answers (src/components/PlanMake.tsx). */

type Section = 0 | 1 | 2 | 3
const SECTIONS = ['Your goal', 'Your day', 'About you', 'Your plan']

interface Step {
  id: string
  section: Section
  title: (a: Answers) => string
  help?: (a: Answers) => string | undefined
  ready: (a: Answers) => boolean
  optional?: boolean
  /** A text button under Continue that answers the question another way and moves on ("I don't have a tape") */
  skip?: { label: string; answer: Partial<Answers> }
  auto?: boolean     // a screen that does its work and moves on by itself: no title, no button
  result?: boolean   // a result to read, not a question: centred, with its own picture and words
  when?: (a: Answers) => boolean
  body: (a: Answers, set: (p: Partial<Answers>) => void, go: { next: () => void; back: () => void }) => ReactNode
}

const timeLabel = (m: number) => {
  const h = Math.floor(m / 60), min = m % 60
  const h12 = ((h + 11) % 12) + 1
  return `${h12}:${String(min).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
const times = range(0, 23 * 60 + 30, 30)
const one = <T extends string>(v: T | undefined) => (v ? [v] : [])
const feetLabel = (inches: number) => `${Math.floor(inches / 12)}′ ${inches % 12}″`

const goals: Option<Goal>[] = [
  { value: 'lose', label: 'Lose fat', icon: <I name="flame" /> },
  { value: 'recomp', label: 'Lose fat and build muscle', icon: <I name="butterfly" /> },
  { value: 'muscle', label: 'Build muscle', icon: <I name="barbell" /> },
  { value: 'steady', label: 'Stay fit', icon: <I name="heartbeat" /> },
]
/** What they burn on a usual day, with the training their plan sets. Shown once, on its own screen. */
const burnWithPlan = (a: Answers) => Math.round(burnOf(a) / 10) * 10

/* The flame for the burn screen. Drawn in layers of shade so each layer can move by itself. */
function FlameArt() {
  const spark = (x: number, y: number, r: number) =>
    <path className="flame flame--spark" d={`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`} fill="#FFD84D" />
  return (
    <svg className="burn-reveal__art" viewBox="0 0 200 200" aria-hidden="true">
      <g className="flame flame--body">
        <path d="M100 14C112 44 150 62 150 112C150 150 128 178 100 178C72 178 50 150 50 112C50 92 58 78 68 66C72 82 80 90 88 92C82 62 88 34 100 14Z" fill="#FF7A1A" />
        <path d="M100 14C112 44 150 62 150 112C150 150 128 178 100 178C122 160 132 110 100 14Z" fill="#F2552C" />
        <path d="M63 106C60 124 65 140 74 151" fill="none" stroke="#FFA95C" strokeWidth="7" strokeLinecap="round" />
        <path className="flame flame--inner" d="M100 92C110 110 126 120 126 140C126 160 114 172 100 172C86 172 74 160 74 140C74 127 81 119 87 111C89 120 93 124 98 124C96 113 96 102 100 92Z" fill="#FFCD0A" />
        <path className="flame flame--core" d="M100 130C107 140 112 146 112 153C112 162 106 168 100 168C94 168 88 162 88 153C88 146 93 140 100 130Z" fill="#FFF0A6" />
      </g>
      {spark(160, 46, 15)}{spark(36, 62, 10)}{spark(168, 150, 8)}
    </svg>
  )
}

/* The number is counted up in front of you, from the body at rest to the full day,
   so it reads as worked out and not as a fixed template. */
function BurnReveal({ calories, from }: { calories: number; from: number }) {
  const [shown, setShown] = useState(from)
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(calories); setDone(true); return }
    let raf = 0
    const t0 = performance.now() + 500, ms = 1400
    const tick = (t: number) => {
      const p = Math.max(0, Math.min(1, (t - t0) / ms))
      setShown(Math.round((from + (calories - from) * (1 - Math.pow(1 - p, 3))) / 10) * 10)
      if (p < 1) raf = requestAnimationFrame(tick); else { setShown(calories); setDone(true) }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [calories, from])
  return (
    <div className="burn-reveal">
      <FlameArt />
      <p className="burn-reveal__lead">Your body burns about</p>
      <h1 className="burn-reveal__num" data-done={done} aria-live="polite">{shown.toLocaleString('en-IN')}</h1>
      <p className="burn-reveal__unit">calories a day</p>
    </div>
  )
}

/** Opens a date field's own picker. Where the browser can't (or refuses, as inside some frames), the field gets focus
    instead, so typing a date still works. */
function openPicker(input: HTMLInputElement) {
  try {
    if (typeof input.showPicker === 'function') { input.showPicker(); return }
  } catch { /* not allowed here: fall back to focus */ }
  input.focus()
}

/** The pace step: the promise up top, the paces as tiles at the bottom, just above Continue. Each tile is the pace's name
    over what it changes. A tap changes the plan's calories, and the lines with them, straight away. */
function PaceStep({ a, set }: { a: Answers; set: (p: Partial<Answers>) => void }) {
  const today = todayKey()
  const picked = pickedPace(a)
  const f = finishOf(a, today, picked)
  if (!f) return null
  return (
    <div className="pace-step">
      <FinishLines f={{ ...f, why: '' }} pace />
      <div className="pace-tiles" role="group" aria-label="Choose your pace">
        {paceTiles(a, today).map(t => (
          <button key={t.pace} type="button" className="option-row pace-tile" aria-pressed={picked === t.pace} onClick={() => set({ pace: t.pace })}>
            <b>{t.name}</b><span>{t.text}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

/** The typed-in numbers stand in when there is no uploaded plan to check. */
const planChecks = (a: Answers) =>
  checkPlan(a, a.planDetail ?? { meals: [], rules: [], workout: [] }, { calories: a.myCalories, protein: a.myProtein })
const healthFor = (a: Answers): Option<Health>[] => [
  ...(a.sex === 'male' ? [] : [{ value: 'pregnant' as Health, label: 'Pregnant or breastfeeding' }]),
  { value: 'diabetes', label: 'Diabetes or prediabetes' },
  { value: 'bp', label: 'Blood pressure' },
  { value: 'thyroid', label: 'Thyroid' },
  ...(a.sex === 'male' ? [] : [{ value: 'pcos' as Health, label: 'PCOS or PCOD' }]),
  { value: 'kidney', label: 'Kidney condition' },
  { value: 'eating', label: 'A hard time with food, like bingeing or restricting' },
  { value: 'none', label: 'None of these' },
]

const STEPS: Step[] = [
  // ── Your goal ────────────────────────────────────────
  {
    id: 'goal', section: 0,
    title: () => "What's your goal?",
    ready: a => !!a.goal,
    body: (a, set) => <OptionRows grid options={goals} selected={one(a.goal)} onPick={v => set({ goal: v })} />,
  },
  {
    id: 'date', section: 0,
    when: a => a.goal !== 'steady',
    title: () => 'Working towards a date?',
    ready: a => a.dateMode === 'pick' || (a.dateMode === 'fixed' && !!a.byDate),
    body: (a, set) => (
      <>
        <OptionRows<'fixed' | 'pick'>
          options={[
            { value: 'fixed', label: 'Yes, I have a date', icon: <I name="calendar-check" /> },
            { value: 'pick', label: 'No, pick one for me', icon: <I name="sparkle" /> },
          ]}
          selected={one(a.dateMode)}
          onPick={v => set({ dateMode: v })}
        />
        {a.dateMode === 'fixed' && (
          // iPhones draw an empty date box as a blank bar, so we draw our own and lay the real one invisibly on top.
          // Desktop Chrome opens its picker only from its own calendar button, so a click (or Enter, Space) opens it here.
          <label className="date-pick date-pick--under date-pick--tap">
            <span className={a.byDate ? '' : 'date-pick__empty'}>
              {a.byDate ? new Date(`${a.byDate}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Pick a date'}
            </span>
            <I name="calendar-check" />
            <input
              type="date" aria-label="Your finish date"
              min={new Date(Date.now() + 28 * 86400000).toISOString().slice(0, 10)}
              value={a.byDate ?? ''}
              onChange={e => set({ byDate: e.target.value || undefined })}
              onClick={e => openPicker(e.currentTarget)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPicker(e.currentTarget) } }}
            />
          </label>
        )}
      </>
    ),
  },
  // ── Your day ─────────────────────────────────────────
  {
    id: 'times', section: 1,
    title: () => 'When does your day start and end?',
    ready: () => true,
    body: (a, set) => (
      <div className="wheels">
        <Wheel label="Wake up" values={times} value={a.wake} format={timeLabel} onChange={v => set({ wake: v })} />
        <Wheel label="Sleep" values={times} value={a.sleep} format={timeLabel} onChange={v => set({ sleep: v })} />
      </div>
    ),
  },
  {
    id: 'work', section: 1,
    title: () => 'When are you at work?',
    ready: () => true,
    body: (a, set) => (
      <div className="wheels">
        <Wheel label="Start" values={times} value={a.workStart} format={timeLabel} onChange={v => set({ workStart: v })} />
        <Wheel label="Finish" values={times} value={a.workEnd} format={timeLabel} onChange={v => set({ workEnd: v })} />
      </div>
    ),
  },
  {
    id: 'gym-time', section: 1,
    title: () => 'When do you usually train?',
    ready: () => true,
    body: (a, set) => (
      <div className="wheels">
        <Wheel values={times} value={a.gymTime} format={timeLabel} onChange={v => set({ gymTime: v })} />
      </div>
    ),
  },
  // ── About you ────────────────────────────────────────
  {
    id: 'sex', section: 2,
    title: () => "What's your sex?",
    help: () => 'Only used to work out what you burn.',
    ready: a => !!a.sex,
    body: (a, set) => (
      <OptionRows<Sex>
        options={[
          { value: 'male', label: 'Male', icon: <I name="gender-male" /> },
          { value: 'female', label: 'Female', icon: <I name="gender-female" /> },
          { value: 'unsaid', label: "I'd rather not say", icon: <I name="user-circle" /> },
        ]}
        selected={one(a.sex)}
        onPick={v => set({ sex: v, weight: a.weight === 70 || a.weight === 60 ? (v === 'female' ? 60 : 70) : a.weight, health: a.health.filter(h => v !== 'male' || (h !== 'pregnant' && h !== 'pcos')) })}
      />
    ),
  },
  {
    id: 'age', section: 2,
    title: () => 'How old are you?',
    ready: () => true,
    body: (a, set) => (
      <div className="wheels">
        <Wheel values={range(18, 80)} value={a.age} format={v => `${v} years`} onChange={v => set({ age: v })} />
      </div>
    ),
  },
  {
    id: 'body', section: 2,
    title: () => 'Your height and weight',
    ready: () => true,
    body: (a, set) => (
      <>
        <div className="segmented" role="group" aria-label="Height unit">
          {(['cm', 'ft'] as const).map(u => (
            <button key={u} type="button" aria-pressed={a.heightUnit === u} onClick={() => set({ heightUnit: u })}>
              {u === 'cm' ? 'cm' : 'feet & inches'}
            </button>
          ))}
        </div>
        <div className="wheels">
          {a.heightUnit === 'ft'
            ? <Wheel key="ft" label="Height" values={range(55, 83)} value={Math.round(a.height / 2.54)} format={feetLabel} onChange={v => set({ height: Math.round(v * 2.54) })} />
            : <Wheel key="cm" label="Height" values={range(140, 210)} value={a.height} format={v => `${v} cm`} onChange={v => set({ height: v })} />}
          <Wheel label="Weight" values={range(35, 180)} value={a.weight} format={v => `${v} kg`} onChange={v => set({ weight: v })} />
        </div>
      </>
    ),
  },
  {
    id: 'waist', section: 2,
    title: () => 'Measure your waist',
    ready: () => true,
    skip: { label: "I don't have a tape", answer: { waistKnown: false } },
    body: (a, set) => (
      <>
        <figure className="waist-art">
          {waistArt && <img src={waistArt} alt="" />}
          <figcaption>Around your belly button</figcaption>
        </figure>
        <div className="segmented" role="group" aria-label="Waist unit">
          {(['in', 'cm'] as const).map(u => (
            <button key={u} type="button" aria-pressed={a.waistUnit === u} onClick={() => set({ waistUnit: u, waistKnown: undefined })}>
              {u === 'in' ? 'inches' : 'cm'}
            </button>
          ))}
        </div>
        <div className="wheels">
          {a.waistUnit === 'in'
            ? <Wheel key="in" values={range(22, 60)} value={Math.round(a.waist / 2.54)} format={v => `${v} in`} onChange={v => set({ waist: Math.round(v * 2.54), waistKnown: undefined })} />
            : <Wheel key="cm" values={range(56, 152)} value={a.waist} format={v => `${v} cm`} onChange={v => set({ waist: v, waistKnown: undefined })} />}
        </div>
      </>
    ),
  },
  {
    id: 'experience', section: 2,
    title: () => 'How long have you been training?',
    ready: a => !!a.experience,
    body: (a, set) => (
      <OptionRows<Experience>
        options={[
          { value: 'new', label: 'Under six months', icon: <I name="battery-low" /> },
          { value: 'back', label: 'On and off', icon: <I name="battery-medium" /> },
          { value: 'regular', label: 'Steadily for a year or more', icon: <I name="battery-full" /> },
        ]}
        selected={one(a.experience)}
        onPick={v => set({ experience: v })}
      />
    ),
  },
  {
    id: 'workday', section: 2,
    title: () => 'What does a usual workday look like?',
    ready: a => !!a.workday,
    body: (a, set) => (
      <>
      <OptionRows<Workday>
        options={[
          { value: 'sitting', label: 'Mostly sitting', icon: <I name="office-chair" /> },
          { value: 'mix', label: 'A mix', icon: <I name="person-simple-walk" /> },
          { value: 'feet', label: 'On my feet', icon: <I name="footprints" /> },
        ]}
        selected={one(a.workday)}
        onPick={v => set({ workday: v })}
      />
      </>
    ),
  },
  {
    id: 'steps', section: 2,
    title: () => 'How much do you walk on a usual day?',
    ready: a => !!a.steps,
    body: (a, set) => (
      <>
        <OptionRows<Steps>
          grid
          options={[
            { value: 'low', label: 'Under 3,000 steps', icon: <I name="office-chair" /> },
            { value: 'some', label: '3,000 to 7,000 steps', icon: <I name="footprints" /> },
            { value: 'good', label: '7,000 to 10,000 steps', icon: <I name="sneaker-move" /> },
            { value: 'lots', label: 'Over 10,000 steps', icon: <I name="person-simple-run" /> },
          ]}
          selected={one(a.steps)}
          onPick={v => set({ steps: v })}
        />
      </>
    ),
  },
  {
    id: 'health', section: 2,
    title: () => 'Anything we should be careful about?',
    help: () => 'This keeps your journey safe.',
    ready: a => a.health.length > 0,
    body: (a, set) => (
      <>
        <OptionRows<Health>
          options={healthFor(a)}
          multi
          selected={a.health}
          onPick={v => set({ health: toggle(a.health, v, ['none']) })}
        />
        {a.health.includes('eating') && (
          <p className="answer-note">Thanks for telling us. No calorie cut, just regular, good meals.</p>
        )}
        {a.health.some(h => h !== 'none' && h !== 'eating') && (
          <p className="answer-note">Thanks for telling us. We'll keep things gentle. Check anything medical with your doctor.</p>
        )}
      </>
    ),
  },
  // ── Your plan ────────────────────────────────────────
  {
    id: 'my-source', section: 3,
    title: () => 'Now, your plan',
    help: () => 'Your diet and your workout week.',
    ready: a => (a.planPicked ?? 0) > 0 || ((a.planSource === 'upload' || a.planSource === 'make') && !!a.planDetail),
    body: (a, set, go) => <PlanUpload a={a} set={set} go={go} />,
  },
  // ── A plan made for them ──
  {
    id: 'make-food', section: 3, when: a => a.planSource === 'make',
    title: () => 'What do you eat?',
    ready: a => !!a.diet,
    body: (a, set) => (
      <OptionRows<Diet> grid
        options={[
          { value: 'veg', label: 'Veg', icon: <I name="leaf" /> },
          { value: 'egg', label: 'Veg and eggs', icon: <I name="egg" /> },
          { value: 'nonveg', label: 'Non-veg', icon: <I name="fish" /> },
          { value: 'vegan', label: 'Vegan', icon: <I name="plant" /> },
        ]}
        selected={one(a.diet)}
        onPick={v => set({ diet: v })}
      />
    ),
  },
  {
    id: 'make-days', section: 3, when: a => a.planSource === 'make',
    title: () => 'How many days a week can you train?',
    ready: () => true,
    body: (a, set) => (
      <div className="wheels">
        <Wheel values={range(2, 6)} value={a.myWorkoutDays && a.myWorkoutDays >= 2 ? Math.min(a.myWorkoutDays, 6) : 3}
          format={v => `${v} days`} onChange={v => set({ myWorkoutDays: v })} />
      </div>
    ),
  },
  {
    id: 'make-place', section: 3, when: a => a.planSource === 'make',
    title: () => 'Where will you train?',
    ready: a => a.workoutTypes.includes('weights') || a.workoutTypes.includes('home'),
    body: (a, set) => (
      <OptionRows<'weights' | 'home'>
        options={[
          { value: 'weights', label: 'At a gym', icon: <I name="barbell" /> },
          { value: 'home', label: 'At home', icon: <I name="house-line" /> },
        ]}
        selected={a.workoutTypes.filter((t): t is 'weights' | 'home' => t === 'weights' || t === 'home').slice(0, 1)}
        onPick={v => set({ workoutTypes: [v], myWorkoutDays: a.myWorkoutDays && a.myWorkoutDays >= 2 ? Math.min(a.myWorkoutDays, 6) : 3 })}
      />
    ),
  },
  {
    // On a plan the app makes, the pace sets the plan's calories, so it's chosen here, before the plan is made.
    // Only when at least two paces really set different calories (none for Stay fit or the no-cut health answers).
    id: 'pace', section: 3, result: true,
    when: a => paceOptions(a).length >= 2,
    title: () => 'Choose your pace',
    ready: () => true,
    body: (a, set) => <PaceStep a={a} set={set} />,
  },
  {
    id: 'making', section: 3, auto: true, when: a => a.planSource === 'make',
    title: () => 'Making your plan',
    ready: () => true,
    body: (a, set, go) => <PlanMaking a={a} set={set} go={go} />,
  },
  {
    id: 'reading', section: 3, auto: true, when: a => a.planSource === 'upload',
    title: () => 'Reading your plan',
    ready: () => true,
    body: (a, set, go) => <PlanReading a={a} set={set} go={go} />,
  },
  {
    id: 'plan-result', section: 3,
    title: a => (a.planSource === 'upload' ? "Here's what we found" : 'Your plan'),
    ready: a => !!a.myNumbersSet && a.myWorkoutDays !== undefined,
    body: (a, set) => (
      <>
        <PlanResult a={a} set={set} />
        {a.planSource === 'make' && <MakeAgain a={a} set={set} />}
      </>
    ),
  },
  {
    id: 'burn', section: 3,
    title: () => 'Your body burns about',
    result: true,
    ready: () => true,
    body: a => <BurnReveal calories={burnWithPlan(a)} from={Math.round(bmr(a) / 10) * 10} />,
  },
  {
    id: 'check', section: 3,
    title: a => headline(planChecks(a)),
    ready: () => true,
    body: (a, set) => <PlanCheck checks={planChecks(a)} calories={a.myCalories} onUse={n => set({ myCalories: n })} />,
  },
  {
    id: 'finish', section: 3, result: true,
    when: a => !!a.goal && a.goal !== 'steady' && a.goal !== 'better',
    title: () => 'Your finish',
    ready: () => true,
    body: a => { const f = finishOf(a, todayKey()); return f ? <FinishLines f={f} /> : null },
  },
]

/** One setup question (title, help line, and its options), so the You page asks it again in a sheet exactly as setup does */
// eslint-disable-next-line react/only-export-components
export function setupQuestion(id: string): Pick<Step, 'title' | 'help' | 'body' | 'ready'> | null {
  const s = STEPS.find(x => x.id === id)
  return s ? { title: s.title, help: s.help, body: s.body, ready: s.ready } : null
}

const FURTHEST = 'disc.setup.furthest'
const readFurthest = () => { try { return Number(localStorage.getItem(FURTHEST) ?? 0) || 0 } catch { return 0 } }

/** `only` opens a single screen to change one thing, then hands back. Used by Edit on the summary. */
export default function Onboarding({ onExit, onDone, only }: { onExit: () => void; onDone: (a: Answers) => void; only?: string }) {
  const saved = useMemo(loadAnswers, [])
  const [answers, setAnswers] = useState<Answers>(saved.answers)
  const steps = useMemo(() => STEPS.filter(s => !s.when || s.when(answers)), [answers])
  const [index, setIndex] = useState(() => {
    const at = only ? steps.findIndex(s => s.id === only) : -1
    return at >= 0 ? at : Math.min(saved.step, steps.length - 1)
  })
  const step = steps[Math.min(index, steps.length - 1)]
  // The furthest screen reached, so swiping in from the right can go forward again
  const [furthest, setFurthest] = useState(() => Math.max(index, readFurthest()))
  useEffect(() => {
    if (index > furthest) { setFurthest(index); try { localStorage.setItem(FURTHEST, String(index)) } catch { /* ignore */ } }
  }, [index, furthest])

  useEffect(() => { saveAnswers(answers, only ? saved.step : index) }, [answers, index, only, saved.step])

  const set = (p: Partial<Answers>) => setAnswers(a => ({ ...a, ...p }))
  const next = () => {
    const a = answers
    if (only) onDone(a)
    else if (index + 1 < steps.length) setIndex(index + 1)
    else {
      try { localStorage.setItem(FURTHEST, String(steps.length)) } catch { /* ignore */ }
      onDone(a)
    }
  }
  // Forward only to screens already reached, and only when this one is answered
  const canForward = !only && !step.auto && step.ready(answers) && index < Math.max(furthest, readFurthest())
  useSwipeNav({ forward: canForward ? next : undefined })
  // Going back skips screens that run by themselves, such as the plan being read
  const back = () => {
    if (only) return onDone(answers)
    let i = index - 1
    while (i >= 0 && steps[i].auto) i--
    if (i < 0) onExit(); else setIndex(i)
  }
  const bare = step.result || step.auto

  // Progress: each part's bar fills with the questions done in it. The question
  // on screen counts as half done, so the bar always shows which part you're in.
  const fill = (sec: Section) => {
    const inSec = steps.filter(s => s.section === sec)
    const done = inSec.filter(s => steps.indexOf(s) < index).length
    const here = step.section === sec ? 0.5 : 0
    return inSec.length ? ((done + here) / inSec.length) * 100 : 0
  }
  const part = `Part ${step.section + 1} of ${SECTIONS.length}`
  const sizes = ([0, 1, 2, 3] as Section[]).map(s => steps.filter(x => x.section === s).length || 1)

  const help = step.help?.(answers)
  return (
    <main className="question" key={step.id}>
      <div className="question__top">
        <BackButton onClick={back} />
        <div className="progress" role="img" aria-label={`${part}, ${SECTIONS[step.section]}`}>
          {([0, 1, 2, 3] as Section[]).map(s => (
            // Each part's bar is as long as its number of questions, so a short part looks short
            <div key={s} className="progress__segment" style={{ flex: sizes[s] }}>
              <div className="progress__fill" style={{ '--value': `${fill(s)}%` } as CSSProperties} />
            </div>
          ))}
        </div>
      </div>
      {!bare && <h1 className={`question__title${help ? '' : ' question__title--alone'}`}>{step.title(answers)}</h1>}
      {!bare && help && <p className="question__help">{help}</p>}
      <div className={`question__body${bare ? ' question__body--result' : ''}`}>{step.body(answers, set, { next, back })}</div>
      {!step.auto && (
        <div className="question__footer">
          <button className="button" disabled={!step.ready(answers)} onClick={() => navigate('forward', next)}>{only ? 'Done' : 'Continue'}</button>
          {step.optional && <button className="text-button" onClick={() => navigate('forward', next)}>Skip for now</button>}
          {step.skip && <button className="text-button" onClick={() => { set(step.skip!.answer); navigate('forward', next) }}>{step.skip.label}</button>}
        </div>
      )}
    </main>
  )
}

