import { useCallback, useEffect, useRef, useState } from 'react'
import { StickerDefs } from './components/Stickers'
import Splash from './screens/Splash'
import Welcome from './screens/Welcome'
import Onboarding from './screens/Onboarding'
import PlanReveal from './screens/PlanReveal'
import Email, { AFTER_GOOGLE } from './screens/Email'
import Code from './screens/Code'
import Home from './screens/Home'
import { startEdgeSwipes, startHardwareBack } from './lib/swipeNav'
import { isDesktop } from './lib/device'
import DesktopFrame from './components/DesktopFrame'
import { supabase } from './lib/supabase'
import { clearAnswers, loadAnswers,  type Answers } from './onboarding/answers'
import { buildPlan } from './onboarding/plan'
import { withFinish } from './onboarding/finish'
import { todayKey } from './today/log'

/*
  Flow
  Splash → Welcome
    Start my journey      → setup questions → plan → email → code → saved → home
    I already have one    → email → code → home
  The whole app works in a phone's browser tab; on a laptop it sits inside a
  phone-sized frame. Once something is logged, Today suggests adding it to the
  home screen (today/InstallCard). Nothing is lost by installing later: the plan
  and the Today log live in the account, so they follow the person.
*/
const SIGNED_IN = 'digin.signedIn'

type Screen = 'splash' | 'welcome' | 'setup' | 'plan' | 'email' | 'code' | 'in'
type Mode = 'save' | 'signin'

export default function App() {
  const [screen, setScreen] = useState<Screen>('splash')
  const [editing, setEditing] = useState<string | null>(null)   // one setup screen opened from the summary's Edit
  const [mode, setMode] = useState<Mode>('signin')
  const [answers, setAnswers] = useState<Answers>(() => loadAnswers().answers)
  const [email, setEmail] = useState('')
  // Remembered on the phone, so opening the app never waits on the network to know he's signed in
  const [signedInAs, setSignedInAs] = useState<string | null>(() => { try { return localStorage.getItem(SIGNED_IN) } catch { return null } })
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    // getSession waits for a Google return (the session arrives in the page address) to be read first
    supabase?.auth.getSession().then(async ({ data, error }) => {
      if (error) return   // no signal or a hiccup: keep what the phone remembers
      const after = localStorage.getItem(AFTER_GOOGLE)
      localStorage.removeItem(AFTER_GOOGLE)
      const signedIn = data.session?.user.email
      if (!signedIn) {
        // Truly signed out: forget the remembered sign-in and leave Home if it was showing
        try { localStorage.removeItem(SIGNED_IN) } catch { /* ignore */ }
        setSignedInAs(null)
        setScreen(s => (s === 'in' ? 'welcome' : s))
        return
      }
      setSignedInAs(signedIn)
      if (after) {
        if (after === 'save') await savePlanFor(loadAnswers().answers)
        setScreen('in')
      } else {
        // The check finished after the splash: go home if nothing else was opened yet
        setScreen(s => (s === 'welcome' || s === 'splash' ? 'in' : s))
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Read through a ref so the splash timer isn't restarted when the session loads
  // Edge swipes for back and forward, anywhere in the app
  const appRef = useRef<HTMLDivElement>(null)
  useEffect(() => (appRef.current ? startEdgeSwipes(appRef.current) : undefined), [])
  useEffect(() => startHardwareBack(), [])

  useEffect(() => {
    try { if (signedInAs) localStorage.setItem(SIGNED_IN, signedInAs) } catch { /* ignore */ }
  }, [signedInAs])

  const signedInRef = useRef(signedInAs)
  signedInRef.current = signedInAs
  const afterSplash = useCallback(() => setScreen(signedInRef.current ? 'in' : 'welcome'), [])
  const toWelcome = useCallback(() => !signedInRef.current, [])
  // The welcome screen is put under the splash as it leaves, so the splash can open onto it
  const [under, setUnder] = useState(false)
  const splashLeaving = useCallback((welcomeNext: boolean) => { if (welcomeNext) setUnder(true) }, [])

  /** Signed out from the You page, or the account deleted: Home has already cleared his things from the phone.
      notice: a one-time line on Welcome ("Your account is deleted.") */
  function signedOut(notice?: string) {
    try { localStorage.removeItem(SIGNED_IN) } catch { /* ignore */ }
    setSignedInAs(null)
    setEmail('')
    setAnswers(loadAnswers().answers)
    setNotice(notice ?? '')
    setScreen('welcome')
  }
  /** He started over: setup again from the first question, with the default answers. Still signed in. */
  const [restart, setRestart] = useState(0)
  function startedOver() {
    setAnswers(loadAnswers().answers)
    setEditing(null)
    setRestart(n => n + 1)
    setScreen('setup')
  }
  const [notice, setNotice] = useState('')

  function start() {
    setScreen('setup')
  }
  function signIn() {
    setMode('signin')
    setScreen('email')
  }

  async function savePlan() { await savePlanFor(answers) }
  async function savePlanFor(answers: Answers) {
    if (!supabase) return
    const plan = buildPlan(answers)
    // The journey's start weight is saved once, here, and never moved by a later change to his weight
    // The finish promise is saved too: in pick mode the date and goal weight it worked out, for Stay fit a review date
    const setup: Answers = withFinish({ ...answers, startKg: answers.startKg ?? answers.weight }, todayKey())
    const { error } = await supabase.auth.updateUser({
      data: { setup, plan: { calories: plan.calories, protein: plan.protein, waterMl: plan.waterMl } },
    })
    if (error) setSaveError("Signed in, but the plan didn't save. We'll try again.")
    else clearAnswers()
  }

  async function verified() {
    setSignedInAs(email)
    if (mode === 'save') await savePlan()
    setScreen('in')
  }

  // Already signed in (set up again from the home screen)? Save straight away.
  async function onSave() {
    if (signedInAs) { await savePlan(); setScreen('in'); return }
    setMode('save')
    setScreen('email')
  }

  const app = (
    <div className="app" data-ground="charcoal" ref={appRef}>
      <StickerDefs />
      {(screen === 'welcome' || (screen === 'splash' && under)) && <Welcome notice={notice} onStart={() => { setNotice(''); start() }} onSignIn={() => { setNotice(''); signIn() }} />}
      {screen === 'splash' && <Splash onDone={afterSplash} onLeave={splashLeaving} toWelcome={toWelcome} />}
      {screen === 'setup' && (
        <Onboarding key={`${editing ?? 'all'}-${restart}`} only={editing ?? undefined} onExit={() => setScreen(signedInAs ? 'in' : 'welcome')} onDone={a => { setAnswers(prev => ({ ...a, container: prev.container ?? a.container })); setEditing(null); setScreen('plan') }} />
      )}
      {screen === 'plan' && (
        <PlanReveal answers={answers} onBack={() => setScreen('setup')} onEdit={() => { setEditing('plan-result'); setScreen('setup') }} onSave={onSave}
          onChange={p => setAnswers(a => ({ ...a, ...p }))} />
      )}
      {screen === 'email' && (
        <Email initial={email} mode={mode} answers={answers}
          onBack={() => setScreen(mode === 'save' ? 'plan' : 'welcome')}
          onSent={e => { setEmail(e); setScreen('code') }} />
      )}
      {screen === 'code' && <Code email={email} onBack={() => setScreen('email')} onVerified={verified} />}
      {screen === 'in' && (
        <>
          <Home who={signedInAs ?? email} onSetUp={() => setScreen('setup')} onStartedOver={startedOver} onSignOut={signedOut} />
          {saveError && <p className="field-note field-note--error" style={{ position: 'absolute', bottom: 90, left: 22, right: 22 }}>{saveError}</p>}
        </>
      )}
    </div>
  )
  return isDesktop() ? <DesktopFrame>{app}</DesktopFrame> : app
}
