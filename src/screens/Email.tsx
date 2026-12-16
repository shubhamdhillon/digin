import { useState, type FormEvent } from 'react'
import BackButton from '../components/BackButton'
import { supabase } from '../lib/supabase'
import { CharacterHello, CharacterPeek } from '../components/Character'
import { I, type IconName } from '../components/icons'
import type { Answers, Goal } from '../onboarding/answers'
import { buildPlan } from '../onboarding/plan'

export const AFTER_GOOGLE = 'disc.afterGoogle'

const looksLikeEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim())

export function friendlyError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('rate limit') || m.includes('security purposes')) return "We've sent a few codes already. Give it a minute and try again."
  if (m.includes('signups not allowed') || m.includes('user not found')) return "We couldn't find an account with that email. Start your journey instead?"
  if (m.includes('not authorized')) return "We can't email that address yet. Dig In is still in testing."
  if (m.includes('fetch') || m.includes('network')) return "Couldn't reach us. Check your internet and try again."
  return 'Something went wrong on our side. Try again?'
}

export default function Email({ initial, mode, answers, onBack, onSent }: {
  initial: string
  mode: 'save' | 'signin'
  answers?: Answers
  onBack: () => void
  onSent: (email: string) => void
}) {
  const [email, setEmail] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Email sign-in is built but hidden for now: Google only
  const [byEmail, setByEmail] = useState(false)

  async function google() {
    if (busy) return
    if (!supabase) { setError("Sign-in isn't set up on this version yet."); return }
    setBusy(true)
    setError('')
    // Google sends the person back to the app with a fresh page load, so remember why they left
    localStorage.setItem(AFTER_GOOGLE, mode)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + '/' },
    })
    if (error) {
      localStorage.removeItem(AFTER_GOOGLE)
      setBusy(false)
      setError(friendlyError(error.message))
    }
  }

  async function send(e: FormEvent) {
    e.preventDefault()
    if (!looksLikeEmail(email) || busy) return
    if (!supabase) { setError("Sign-in isn't set up on this version yet."); return }
    setBusy(true)
    setError('')
    const clean = email.trim().toLowerCase()
    const { error } = await supabase.auth.signInWithOtp({ email: clean, options: { shouldCreateUser: mode === 'save' } })
    setBusy(false)
    if (error) setError(friendlyError(error.message))
    else onSent(clean)
  }

  const title = mode === 'save' ? 'Save your plan' : 'Welcome back'
  const help = mode === 'save' ? 'So it stays with you on any phone.' : 'Sign in the way you did last time.'

  if (!byEmail) return (
    <div className="question account">
      <div className="question__top"><BackButton onClick={onBack} /></div>
      <div className="account__stage">
        {mode === 'save' && answers ? <PlanCard answers={answers} /> : <CharacterHello />}
      </div>
      <h1 className="account__title">{title}</h1>
      <p className="account__sub">{help}</p>
      {error && <p className="field-note field-note--error" role="alert">{error}</p>}
      <div className="account__footer">
        <button className="button button--google" type="button" onClick={google} disabled={busy}>
          <GoogleMark />
          {busy ? 'Opening Google…' : 'Continue with Google'}
        </button>
      </div>
    </div>
  )

  return (
    <form className="question" onSubmit={send} noValidate>
      <div className="question__top"><BackButton onClick={() => { setByEmail(false); setError('') }} /></div>
      <h1 className="question__title">{mode === 'save' ? 'Your email' : 'Your email'}</h1>
      <p className="question__help">We'll email you a short code. No password needed.</p>

      <input
        className="field"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="send"
        placeholder="you@work.com"
        autoFocus
        value={email}
        onChange={e => { setEmail(e.target.value); setError('') }}
        aria-label="Email"
      />
      {error
        ? <p className="field-note field-note--error" role="alert">{error}</p>
        : <p className="field-note">Only used to sign you in. No newsletters.</p>}

      <div className="question__footer">
        <button className="button" type="submit" disabled={!looksLikeEmail(email) || busy}>
          {busy ? 'Sending…' : 'Send my code'}
        </button>
      </div>
    </form>
  )
}

/* Google's own four-colour G, as their sign-in button rules ask */
function GoogleMark() {
  return (
    <svg className="button--google__mark" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

const GOAL: Record<Goal, string> = {
  lose: 'Lose fat', recomp: 'Lose fat, build muscle', muscle: 'Build muscle', steady: 'Stay fit', better: 'Feel better',
}

/* What they are about to save, made from their own answers, with him peeking over the corner. */
function PlanCard({ answers: a }: { answers: Answers }) {
  const plan = buildPlan(a)
  const finish = a.byDate
    ? new Date(`${a.byDate}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : undefined
  const days = a.myWorkoutDays
  const rows: { icon: IconName; label: string; value?: string }[] = [
    { icon: 'flame', label: 'Goal', value: a.goal ? GOAL[a.goal] : undefined },
    { icon: 'calendar-check', label: 'Finish', value: finish },
    { icon: 'bowl-food', label: 'Daily target', value: plan.calories ? `${plan.calories.toLocaleString('en-IN')} kcal` : undefined },
    days ? { icon: 'barbell', label: 'Training', value: `${days} ${days === 1 ? 'day' : 'days'} a week` }
         : { icon: 'barbell', label: 'Protein', value: plan.protein ? `${plan.protein} g a day` : undefined },
  ]
  return (
    <div className="save-card" aria-label="Your plan">
      <CharacterPeek className="save-card__peek" />
      <div className="save-card__behind" />
      <div className="save-card__card">
        <div className="save-card__head"><b>Your plan</b><span>Ready</span></div>
        {rows.filter(r => r.value).map(r => (
          <div className="save-card__row" key={r.label}>
            <span className="save-card__icon"><I name={r.icon} /></span>
            <span className="save-card__label">{r.label}</span>
            <span className="save-card__value">{r.value}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
