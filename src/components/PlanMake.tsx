import { useEffect, useState } from 'react'
import { madeFor, makeError, makePlan, makeTargets } from '../lib/makePlan'
import { remakeFor } from '../today/you'
import type { ReadPlanResult } from '../lib/readPlan'
import type { Answers } from '../onboarding/answers'

type Set = (p: Partial<Answers>) => void
interface Go { next: () => void; back: () => void }

/** Every new plan has its pace on record: Steady unless he chose another */
const paced = (a: Answers): Answers => ({ ...a, pace: a.pace ?? 'steady' })

/** Saves a made plan the same way an uploaded one is saved, so every screen after treats them alike. */
function keep(a: Answers, set: Set, r: ReadPlanResult) {
  set({
    pace: a.pace,
    planSource: 'make', planPicked: 0, planMadeFor: madeFor(a),
    planFound: { summary: r.summary, estimated: false, found: [] },
    planDetail: { meals: r.meals, rules: r.rules, workout: r.workout },
    myNumbersSet: true,
    myCalories: makeTargets(a).calories,
    myProtein: r.protein ?? makeTargets(a).protein,
    myWorkoutDays: r.workoutDays,
  })
}

/* Makes the plan, with the same page picture as reading one, then moves on by itself. */
const LINES = ['Picking your meals', 'Fitting them to your day', 'Planning your week']
export function PlanMaking({ a, set, go }: { a: Answers; set: Set; go: Go }) {
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    // Already made from these same answers: carry on
    if (a.planDetail && a.planMadeFor === madeFor(a)) { go.next(); return }
    let gone = false
    const wait = new Promise(r => setTimeout(r, 2400))   // long enough to see what is happening
    const at = paced(a)
    Promise.all([makePlan(at), wait]).then(([r]) => {
      if (gone) return
      keep(at, set, r)
      go.next()
    }).catch(e => {
      if (!gone) setError(makeError(e))
    })
    return () => { gone = true }
    // Runs once per attempt, with the answers on screen when it starts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt])

  return <MakingScreen error={error} onRetry={() => { setError(''); setAttempt(n => n + 1) }} onBack={go.back} />
}

/** Setup's plan check, when his chosen calories no longer fit the meals just made: the meals made again for that number,
    with the making screen. Only the meals are taken (withRemadePlan). Made, it saves them with his number; Go back
    (after an error) keeps everything as it was, his number included. */
export function MealsRemake({ a, calories, set, onDone }: { a: Answers; calories: number; set: Set; onDone: () => void }) {
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let gone = false
    const wait = new Promise(r => setTimeout(r, 2400))
    const at: Answers = { ...paced(a), myCalories: calories }
    Promise.all([remakeFor(at, x => makePlan(x, 0, calories)), wait]).then(([next]) => {
      if (gone) return
      set({ myCalories: calories, planDetail: next.planDetail, planFound: next.planFound, planMadeFor: next.planMadeFor })
      onDone()
    }).catch(e => { if (!gone) setError(makeError(e)) })
    return () => { gone = true }
    // Runs once per attempt, with the answers on screen when it starts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt])
  return <MakingScreen error={error} onRetry={() => { setError(''); setAttempt(n => n + 1) }} onBack={onDone} />
}

/** The screen while a plan is made: the page picture, "Making your plan" and a line that changes. On an error, the
    message with Try again and Go back. Setup's making step and the You page's new pace both show it. */
export function MakingScreen({ error, onRetry, onBack }: { error: string; onRetry: () => void; onBack: () => void }) {
  // The line under "Making your plan" changes every 1.6 s
  const [line, setLine] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setLine(n => n + 1), 1600)
    return () => clearInterval(t)
  }, [])
  if (error) return (
    <div className="reading">
      <p className="reading__title" role="alert">{error}</p>
      <button type="button" className="button" style={{ marginTop: 24 }} onClick={onRetry}>Try again</button>
      <button type="button" className="text-button" onClick={onBack}>Go back</button>
    </div>
  )
  return (
    <div className="reading" aria-live="polite">
      <PageArt />
      <p className="reading__title">Making your plan</p>
      <p className="reading__line" key={line}>{LINES[line % LINES.length]}</p>
    </div>
  )
}


/** Under a made plan: a different set of dishes, same numbers. */
export function MakeAgain({ a, set }: { a: Answers; set: Set }) {
  const [busy, setBusy] = useState(false)
  const [tries, setTries] = useState(1)
  const [error, setError] = useState('')
  return (
    <div className="make-again">
      {error && <p className="field-note" role="alert">{error}</p>}
      <button type="button" className={`text-button ${busy ? 'is-busy' : ''}`} disabled={busy}
        onClick={() => {
          setBusy(true); setError('')
          makePlan(paced(a), tries).then(r => { keep(paced(a), set, r); setTries(n => n + 1) })
            .catch(e => setError(makeError(e)))
            .finally(() => setBusy(false))
        }}>
        {busy ? 'Making a new one' : 'Make a different one'}
      </button>
    </div>
  )
}

function PageArt() {
  return (
    <svg className="reading__art" viewBox="0 0 160 190" aria-hidden="true">
      <rect x="22" y="14" width="116" height="156" rx="16" style={{ fill: 'var(--art-page)' }} />
      <rect x="22" y="14" width="116" height="156" rx="16" fill="none" style={{ stroke: 'var(--art-page-line)' }} strokeWidth="2" />
      {[40, 62, 84, 106, 128].map((y, i) => (
        <g key={y} className="making__row" style={{ animationDelay: `${i * 0.35}s` }}>
          <circle cx="42" cy={y + 5} r="5" fill={['#FF7A1A', '#785EFF', '#2297F8', '#2FB344', '#F0428A'][i]} />
          <rect x="56" y={y} width={[58, 44, 64, 38, 52][i]} height="10" rx="5" style={{ fill: 'var(--art-bar)' }} />
        </g>
      ))}
      <path className="reading__spark" d="M146 6Q146 18 158 18Q146 18 146 30Q146 18 134 18Q146 18 146 6Z" fill="#FFD84D" />
      <path className="reading__spark reading__spark--late" d="M12 150Q12 158 20 158Q12 158 12 166Q12 158 4 158Q12 158 12 150Z" fill="#FFD84D" />
    </svg>
  )
}
