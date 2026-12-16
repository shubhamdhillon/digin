import { useEffect, useMemo, useRef, useState } from 'react'
import { MAX_PLAN_FILES, readPlan, ReadPlanError } from '../lib/readPlan'
import { pendingPlan } from '../lib/planFiles'
import type { Answers } from '../onboarding/answers'
import { I } from './icons'

type Set = (p: Partial<Answers>) => void
interface Go { next: () => void; back: () => void }

/* Step 1 of 3 for a plan: pick the files. They show as attachments in the box.
   Nothing is read until Continue. */
export function PlanUpload({ a, set, go }: { a: Answers; set: Set; go: Go }) {
  const input = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>(pendingPlan.get())
  const [note, setNote] = useState('')
  const thumbs = useMemo(() => files.map(f => (f.type.startsWith('image/') ? URL.createObjectURL(f) : '')), [files])
  useEffect(() => () => thumbs.forEach(u => u && URL.revokeObjectURL(u)), [thumbs])

  const keep = (next: File[]) => {
    pendingPlan.set(next)
    setFiles(next)
    set({ planSource: next.length || a.planDetail ? 'upload' : undefined, planPicked: next.length })
  }
  const add = (list: FileList | null) => {
    const all = [...files, ...Array.from(list ?? [])]
    setNote(all.length > MAX_PLAN_FILES ? `Up to ${MAX_PLAN_FILES} pages. We kept the first ${MAX_PLAN_FILES}.` : '')
    keep(all.slice(0, MAX_PLAN_FILES))
    if (input.current) input.current.value = ''
  }
  const alreadyRead = !files.length && a.planSource === 'upload' && !!a.planDetail

  const made = a.planSource === 'make' && !!a.planDetail
  return (
    <>
      <button type="button" className="option-row make-row" aria-pressed={made}
        onClick={() => { pendingPlan.set([]); setFiles([]); set({ planSource: 'make', planPicked: 0 }); go.next() }}>
        <span className="option-row__icon"><I name="magic-wand" /></span>
        <span className="option-row__text">
          <span className="option-row__label">{made ? 'Your plan is made' : 'Make one for me'}</span>
          <span className="option-row__hint">{made ? 'Tap to see it again' : 'Meals and a training week'}</span>
        </span>
      </button>
      <p className="or-line"><span>or bring yours</span></p>
      <input ref={input} type="file" accept="image/*,application/pdf" multiple hidden onChange={e => add(e.target.files)} />
      {files.length === 0 ? (
        <button type="button" className="dropbox" onClick={() => input.current?.click()}>
          <span className="dropbox__plus" aria-hidden="true">+</span>
          <span className="dropbox__title">{alreadyRead ? 'Your plan is in' : 'Add your plan'}</span>
          <span className="dropbox__hint">{alreadyRead ? 'Tap to upload a different one' : 'Photos or a PDF'}</span>
        </button>
      ) : (
        <div className="dropbox dropbox--filled">
          {files.map((f, i) => (
            <div key={i} className="attach">
              {thumbs[i] ? <img src={thumbs[i]} alt="" /> : <span className="attach__pdf">PDF</span>}
              <button type="button" className="attach__remove" aria-label={`Remove ${f.name}`} onClick={() => keep(files.filter((_, j) => j !== i))}>×</button>
            </div>
          ))}
          {files.length < MAX_PLAN_FILES && (
            <button type="button" className="attach attach--add" aria-label="Add another page" onClick={() => input.current?.click()}>+</button>
          )}
        </div>
      )}
      {note && <p className="field-note" style={{ marginTop: 10 }}>{note}</p>}
      <button type="button" className="text-button" style={{ marginTop: 18 }}
        onClick={() => { pendingPlan.set([]); set({ planSource: 'type', planPicked: 0, planDetail: undefined, planFound: undefined }); go.next() }}>
        I'll type it in instead
      </button>
    </>
  )
}

/* Step 2 of 3: the app reads the files. Shows a page being scanned, then moves on by itself. */
const LINES = ['Finding your meals', 'Finding your gym days', 'Adding it up']
export function PlanReading({ a, set, go }: { a: Answers; set: Set; go: Go }) {
  const [error, setError] = useState('')
  const [line, setLine] = useState(0)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const t = setInterval(() => setLine(n => (n + 1) % LINES.length), 1400)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    let gone = false
    const files = pendingPlan.get()
    // Nothing new to read: already read means carry on, otherwise go back and pick a file
    if (!files.length) { if (a.planDetail) go.next(); else go.back(); return }
    const wait = new Promise(r => setTimeout(r, 2200))   // long enough to see what is happening
    pendingPlan.once(() => Promise.all([readPlan(files), wait]).then(([r]) => r)).then(r => {
      if (gone) return
      if (r.notAPlan || (!r.calories && !r.protein && r.workoutDays === undefined && !r.meals.length)) {
        setError("We couldn't find a plan in that. Try another page, or type it in.")
        return
      }
      pendingPlan.set([])
      // Something with no calories (creatine, black coffee) is a rule to follow, not a meal to tick
      const isMeal = (m: (typeof r.meals)[number]) => !(m.calories && m.calories[1] === 0)
      const meals = r.meals.filter(isMeal)
      const rules = [...r.rules, ...r.meals.filter(m => !isMeal(m)).map(m => m.items[0] ?? m.name).filter(Boolean)]
      set({
        planSource: 'upload', planPicked: 0,
        planFound: { summary: r.summary, estimated: r.estimated, found: [] },
        planDetail: { caloriesRange: r.caloriesRange, proteinRange: r.proteinRange, meals, rules, workout: r.workout },
        myNumbersSet: !!(r.calories || r.protein),
        ...(r.calories ? { myCalories: r.calories } : {}),
        ...(r.protein ? { myProtein: r.protein } : {}),
        myWorkoutDays: r.workoutDays,
        ...(r.waterMl ? { myWaterMl: r.waterMl } : {}),
      })
      go.next()
    }).catch(e => {
      if (gone) return
      setError(e instanceof ReadPlanError ? e.message : "We couldn't read that one. Try again, or type it in.")
    })
    return () => { gone = true }
    // Runs once per attempt. The answers it reads are the ones on screen when it starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt])

  if (error) return (
    <div className="reading">
      <p className="reading__title" role="alert">{error}</p>
      <button type="button" className="button" style={{ marginTop: 24 }} onClick={go.back}>Pick another file</button>
      <button type="button" className="text-button" onClick={() => { pendingPlan.set([...pendingPlan.get()]); setError(''); setAttempt(n => n + 1) }}>Try again</button>
    </div>
  )
  return (
    <div className="reading" aria-live="polite">
      <svg className="reading__art" viewBox="0 0 160 190" aria-hidden="true">
        <rect x="22" y="14" width="116" height="156" rx="16" style={{ fill: 'var(--art-page)' }} />
        <rect x="22" y="14" width="116" height="156" rx="16" fill="none" style={{ stroke: 'var(--art-page-line)' }} strokeWidth="2" />
        {[40, 62, 84, 106, 128].map((y, i) => (
          <g key={y}>
            <circle cx="42" cy={y + 5} r="5" fill={['#FF7A1A', '#785EFF', '#2297F8', '#2FB344', '#F0428A'][i]} />
            <rect x="56" y={y} width={[58, 44, 64, 38, 52][i]} height="10" rx="5" style={{ fill: 'var(--art-bar)' }} />
          </g>
        ))}
        <rect className="reading__scan" x="14" y="20" width="132" height="6" rx="3" style={{ fill: 'var(--action)' }} />
        <path className="reading__spark" d="M146 6Q146 18 158 18Q146 18 146 30Q146 18 134 18Q146 18 146 6Z" fill="#FFD84D" />
        <path className="reading__spark reading__spark--late" d="M12 150Q12 158 20 158Q12 158 12 166Q12 158 4 158Q12 158 12 150Z" fill="#FFD84D" />
      </svg>
      <p className="reading__title">Reading your plan</p>
      <p className="reading__line" key={line}>{LINES[line]}</p>
    </div>
  )
}
