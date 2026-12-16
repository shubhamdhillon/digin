/*
  /privacy and /terms. Open to anyone, signed in or not: main.tsx shows these
  instead of the app when the address is one of them. Linked from Welcome.
*/
import { useEffect, useRef } from 'react'
import { isDesktop } from '../lib/device'
import { startEdgeSwipes } from '../lib/swipeNav'
import BackButton from '../components/BackButton'
import DesktopFrame from '../components/DesktopFrame'

export type LegalPage = 'privacy' | 'terms'

const UPDATED = '16 December 2026'
const EMAIL = 'dlnshubs@gmail.com'
const OPENING = "Dig In is a personal project that helps you reach a fitness goal by a date you set. It's free and isn't a commercial product."
const Mail = () => <a href={`mailto:${EMAIL}`}>{EMAIL}</a>

function Privacy() {
  return (
    <>
      <h1 className="question__title">Privacy policy</h1>
      <p className="legal__date">Last updated: {UPDATED}</p>
      <p>{OPENING} This page explains what it collects, where that goes, and how to have it deleted.</p>

      <h2>What Dig In collects</h2>
      <ul>
        <li><b>Your account.</b> If you sign in with Google, your name and email address. If you sign in with an email code, your email address.</li>
        <li><b>Your setup and plan.</b> Your answers to the setup questions, such as your goal, body measurements, diet and workout routine, and the plan made from them.</li>
        <li><b>Your daily log.</b> What you mark on Today: meals, extra food, water, workouts and walks, including what you type or say about your food.</li>
        <li><b>Plans you upload.</b> If you upload photos or a PDF of a diet or fitness plan, it's read to fill in your plan.</li>
      </ul>

      <h2>Where it's stored</h2>
      <p>Your account, plan and daily log are stored with Supabase, a database service, so they're there on any device you sign in on. A copy is also kept on your phone so the app works without signal.</p>

      <h2>What's sent to Google's Gemini AI</h2>
      <p>To estimate calories and build plans, some of your data is sent to Google's Gemini AI:</p>
      <ul>
        <li>what you type or say about your food (voice recordings are sent as audio)</li>
        <li>photos or PDFs of plans you upload</li>
        <li>your setup answers, when Dig In makes a plan for you</li>
      </ul>
      <p>Gemini only estimates and reads. Your targets and how your day went are worked out by the app itself. Dig In uses Gemini's free tier, so Google may use what's sent to improve its products, and people at Google may review it. Don't include anything you wouldn't want shared.</p>

      <h2>What I don't do</h2>
      <p>I don't sell your data, and I don't use it for advertising.</p>

      <h2>Deleting your data</h2>
      <p>Email me at <Mail /> from the address you sign in with and ask me to delete your account. I'll delete your account, plan and daily log, and reply to confirm.</p>

      <h2>Changes</h2>
      <p>If this policy changes, the date at the top will change too.</p>
    </>
  )
}

function Terms() {
  return (
    <>
      <h1 className="question__title">Terms of use</h1>
      <p className="legal__date">Last updated: {UPDATED}</p>
      <p>{OPENING} By using it you agree to these terms.</p>

      <h2>What Dig In is</h2>
      <p>Dig In helps you reach a fitness goal by a date you set. It turns your goal into a daily plan for food and training, and it's honest with you along the way: it shows whether you're on track, how far your finish date has drifted when you slip, and what it takes to get back. Its calorie, protein and date numbers are estimates based on what you log, so they're only as accurate as your log.</p>

      <h2>Not medical advice</h2>
      <p>Dig In is not a doctor, dietitian or trainer, and nothing in it is medical advice. Talk to a doctor before changing your diet or exercise, especially if you're pregnant, have a health condition, or take medication.</p>

      <h2>Use at your own risk</h2>
      <p>You decide what to eat and how to train. I'm not responsible for any injury, illness or other harm from following anything in the app.</p>

      <h2>Changes to the service</h2>
      <p>I may change Dig In, or stop running it, at any time.</p>

      <h2>Questions</h2>
      <p>Email me at <Mail />.</p>
    </>
  )
}

export default function Legal({ page }: { page: LegalPage }) {
  useEffect(() => {
    document.title = page === 'privacy' ? 'Privacy policy · Dig In' : 'Terms of use · Dig In'
  }, [page])

  // Back to wherever they came from in the app, or to the start if the page was opened directly
  const back = () => {
    if (document.referrer.startsWith(location.origin) && history.length > 1) history.back()
    else location.assign('/')
  }

  // Swiping in from the left edge goes back, as on every other screen
  const appRef = useRef<HTMLDivElement>(null)
  useEffect(() => (appRef.current ? startEdgeSwipes(appRef.current) : undefined), [])

  const app = (
    <div className="app" data-ground="charcoal" ref={appRef}>
      <main className="question legal">
        <div className="question__top"><BackButton onClick={back} /></div>
        {page === 'privacy' ? <Privacy /> : <Terms />}
      </main>
    </div>
  )
  return isDesktop() ? <DesktopFrame>{app}</DesktopFrame> : app
}
