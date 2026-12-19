/*
  The signed-in app: Today and Journey, with the sheets they open.
  Every tap is saved on the phone straight away, so nothing waits for signal,
  then sent to the account so it follows the person to every device.
*/
import { catchUpReset, CACHE, deleteAccount, deletedUser, exportData, forgetPerson, LIFTS_ASKED, MARK, NAME, resetNewer, shareOrDownload, startOver, UNSENT } from '../lib/account'
import { syncJournal } from '../lib/journalSync'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { defaultAnswers, loadAnswers, type Answers } from '../onboarding/answers'
import { Art, Check, Coin, Flag, WaterDrop, type ArtName } from '../today/Art'
import { TodayView } from '../today/TodayView'
import { Tour, type TourStep } from '../today/Tour'
import { JourneyView } from '../today/JourneyView'
import { TapeSheet, type TapeOpen } from '../today/TapeSheet'
import { openCheck } from '../today/tape'
import {
  DaySheet, NightSheet, PlusSheet, RestSheet, WalkSheet, WaterSheet, WeekSheet, WeightSheet, WorkoutSheet,
} from '../today/sheets'
import { ExtrasSheet, type ExtrasActions } from '../today/ExtrasSheet'
import { AskSheet } from '../today/AskSheet'
import { rememberAsked, type AskAnswer } from '../today/ask'
import { eatAsked, kcalText } from '../today/extras'
import { Sheet, SheetHead } from '../today/Sheet'
import { MainButton, QuietLink } from '../today/kit'
import { MealSheet, type MealActions } from '../today/MealSheet'
import { askItemKcal, cap, linkStruck, mealTotal, plannedRows, readMeal, SLOW_MS, withKept } from '../today/meal'
import { getDraft, handOver, onLearn, putDraft, resumeReads } from '../today/drafts'
import { lessonOf, remember, used } from '../today/foods'
import { patchPending } from '../today/useFoodQueue'
import { catOf } from '../today/food'
import { useFoodQueue } from '../today/useFoodQueue'
import { useJournalSync } from '../today/useJournalSync'
import { deviceId, newId, stampJournal } from '../today/merge'
import { InstallCard } from '../today/InstallCard'
import { forgetVoice, READER_VERSION, type FoodRead } from '../lib/readFood'
import { entryOf, MEAL_COLOR, shortName, withPlanEntry } from '../today/plan'
import {
  addDays, dayLog, freshJournal, loadJournal, peekJournal, minutesNow, saveJournal, todayKey, withDay,
  type DayLog, type Journal, type MealLog,
} from '../today/log'
import { evalDay, makeCtx, owedWorkout, planFor } from '../today/score'
import { navigate, useSwipeNav } from '../lib/swipeNav'
import { firstWeight, fmtKg, lastBefore, latestWeight, trendOf, weighCard, withWeight } from '../today/weight'
import { addedText, addWater, fixSizes, forgetLast, noteAdd, removeWater, sizeWord, takeLast, usualMl, waterOf } from '../today/water'
import { ICON, NAV } from '../today/palette'
import { YouView } from '../today/YouView'
import { sameFinishAnswer, withFinish } from '../onboarding/finish'
import { ConfirmSheet, PaceSheet, RemakeLayer, FinishSheet, EditSheet, FeedbackSheet, SignOutSheet, WhySheet, StartOverSheet, DeleteSheet } from '../today/youSheets'
import {
  applyAnswers, drift as driftOf, markOf, paceAnswers, paceConfirmRows, planMoves, remakeNeeded, samePace, savedToast, saveBeforeSignOut, unsavedCount,
  type RowId, type SyncMark, type Tile,
} from '../today/you'
import type { Pace } from '../onboarding/answers'

type SheetState =
  | { kind: 'meal'; key: string; id: string }
  | { kind: 'extras'; key: string; adding?: boolean; focus?: string }
  | { kind: 'ask' }
  | { kind: 'workout'; key: string }
  | { kind: 'rest'; key: string }
  | { kind: 'water'; key: string }
  | { kind: 'weight'; due?: 'due' | 'missed' }
  | { kind: 'tape'; open: TapeOpen }
  | { kind: 'day'; key: string }
  | { kind: 'week'; monday: string }
  | { kind: 'walk'; key: string }
  | { kind: 'plus' }
  | { kind: 'night'; key: string; mealId?: string }
  | { kind: 'you-edit'; row: RowId; start?: number; keep?: Partial<Answers> }
  | { kind: 'you-confirm'; row: RowId; patch: Partial<Answers>; start?: number }
  | { kind: 'you-finish'; patch: Partial<Answers> }
  | { kind: 'you-pace' }
  | { kind: 'you-pace-confirm'; pace: Pace }
  | { kind: 'you-why'; tile: Tile }
  | { kind: 'feedback' }
  | { kind: 'signout'; n: number }
  | { kind: 'start-over' }
  | { kind: 'delete' }

interface ToastMsg { text: string; icon?: ArtName; color?: string; water?: number }
interface Toast extends ToastMsg { undo?: () => void; id: number }

const TOUR = 'digin.tour.v1'

function readCache(who: string): Answers | null {
  try { const raw = localStorage.getItem(CACHE(who)); return raw ? { ...defaultAnswers, ...JSON.parse(raw) } : null } catch { return null }
}
function writeCache(who: string, a: Answers) {
  try { localStorage.setItem(CACHE(who), JSON.stringify(a)) } catch { /* ignore */ }
}
/* A change to his setup answers made on Today (water's usual size): kept on the phone at once, then sent to the
   account the way setup saves it. Until the account has it, the phone's copy wins and it's sent again. */
const isUnsent = (who: string) => { try { return localStorage.getItem(UNSENT(who)) === '1' } catch { return false } }
/** Each send is numbered: only the newest one clears "not sent", so an older one finishing late can't hide a newer change */
let setupSends = 0
function sendSetup(who: string, a: Answers): Promise<boolean> {
  try { localStorage.setItem(UNSENT(who), '1') } catch { /* ignore */ }
  if (!supabase || (typeof navigator !== 'undefined' && navigator.onLine === false)) return Promise.resolve(false)
  const mine = ++setupSends
  return supabase.auth.updateUser({ data: { setup: a } })
    .then(({ error }) => {
      // Not his details: only what went wrong, so a failing save shows up in the browser's console
      if (error) { console.warn('Setup answers not saved to the account:', error.status, error.message); return false }
      if (mine === setupSends) try { localStorage.removeItem(UNSENT(who)) } catch { /* ignore */ }
      return true
    })
    .catch(() => false)   // sent again when the phone is back online
}
/* His name from the Google account (NAME), kept on the phone so the You button never waits for the network.
   MARK: what the account had at the last sync it confirmed; the sign-out check counts what came after. */
function readMark(who: string): SyncMark | null {
  try { const raw = localStorage.getItem(MARK(who)); return raw ? JSON.parse(raw) as SyncMark : null } catch { return null }
}
const hasSetup = (a: Answers) => !!(a.goal || a.planSource || a.myNumbersSet)

export default function Home({ who, preset, onSetUp, onStartedOver, onSignOut }: {
  who: string; preset?: Answers; onSetUp: () => void
  /** He started over on this phone: setup from the first question */
  onStartedOver: () => void
  /** Out to Welcome, with a one-time line when the account was deleted */
  onSignOut: (notice?: string) => void
}) {
  const [a, setA] = useState<Answers | null | undefined>(preset ?? undefined)
  /** He started over on another device: the setup screen says so */
  const [elsewhere, setElsewhere] = useState(false)
  /** A new log after catching up with a start over: Today opens fresh on it */
  const [epoch, setEpoch] = useState(0)

  /**
   * Reads the account before anything is sent. The account gone (deleted on another device): out, and this phone
   * forgets him. Started over on another device since this phone's log began: this phone clears itself and starts a
   * fresh log in that era. Otherwise hands back the account's metadata; {} when it couldn't be read (offline).
   */
  const checkAccount = useCallback(async (): Promise<{ meta?: Record<string, unknown> } | null> => {
    if (!supabase) return {}
    const { data, error } = await supabase.auth.getUser()
    if (error) {
      if (!deletedUser(error)) return {}
      await supabase.auth.signOut({ scope: 'local' }).catch(() => null)
      forgetPerson(who, forgetVoice)
      onSignOut('This account was deleted.')
      return null
    }
    const meta = (data.user?.user_metadata ?? {}) as Record<string, unknown>
    const local = peekJournal(who)
    // A phone with no log yet (signing in here for the first time) starts in the account's era: nothing to clear
    if (!local) {
      if (typeof meta.resetAt === 'number') saveJournal(who, freshJournal(new Date(), meta.resetAt))
      return { meta }
    }
    if (resetNewer(meta.resetAt, local.era)) {
      catchUpReset(who, meta.resetAt, forgetVoice)
      setEpoch(n => n + 1)
      // A plan made since on the other device is his plan now; with none yet, setup, saying why
      const s = meta.setup as Partial<Answers> | null | undefined
      if (s) { const merged = { ...defaultAnswers, ...s }; setA(merged); writeCache(who, merged) }
      else { setElsewhere(true); setA(null) }
      return null
    }
    return { meta }
  }, [who, onSignOut])

  useEffect(() => {
    if (preset) return
    const cached = readCache(who)
    if (cached) setA(cached)
    const fallback = () => { if (!cached) { const local = loadAnswers().answers; setA(hasSetup(local) ? local : null) } }
    if (!supabase) { fallback(); return }
    // Offline, as before: a change the account doesn't have yet stays the phone's, and goes when it can
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (cached && isUnsent(who)) sendSetup(who, cached)
      else fallback()
      return
    }
    // Online: the account is read first, so a start over or a delete elsewhere is seen before an unsent plan is sent
    let gone = false
    void checkAccount().then(r => {
      if (gone || !r) return
      if (cached && isUnsent(who)) { sendSetup(who, cached); return }
      const s = r.meta?.setup as Partial<Answers> | null | undefined
      if (s) { const merged = { ...defaultAnswers, ...s }; setA(merged); writeCache(who, merged) }
      // The account has no plan: set up (a half-done setup draft on the phone isn't a plan)
      else if (r.meta) setA(cached ?? null)
      else fallback()
    }).catch(fallback)
    return () => { gone = true }
  }, [who, preset, checkAccount])

  if (a === undefined) return <main className="home home--loading" aria-busy="true" />
  if (a === null) {
    return (
      <main className="question">
        <div className="question__top" />
        <h1 className="question__title">Let's set up your plan</h1>
        <p className="question__help">It takes a few minutes. Today fills in from it.</p>
        <div className="question__footer">
          {elsewhere && <p className="question__help">You started over on another device.</p>}
          <button className="button" onClick={onSetUp}>Set up my plan</button>
        </div>
      </main>
    )
  }
  // Every saved change brings the plan log up to date, so a change that moves a number counts from today, never backwards
  const save = (next: Answers) => {
    const logged = withPlanEntry(a, next, todayKey(new Date()))
    setA(logged); writeCache(who, logged); sendSetup(who, logged)
  }
  return <HomeIn key={epoch} who={who} a={a} onAnswers={save} onSignOut={onSignOut} onStartedOver={onStartedOver}
    onCheck={() => checkAccount().then(r => !!r, () => true)} />
}

type Tab = 'today' | 'journey'

function HomeIn({ who, a, onAnswers, onSignOut, onStartedOver, onCheck }: {
  who: string; a: Answers; onAnswers: (a: Answers) => void; onSignOut: (notice?: string) => void
  onStartedOver: () => void
  /** Reads the account again: a start over or a delete on another device. False when this phone was cleared. */
  onCheck: () => Promise<boolean>
}) {
  const [clock, setClock] = useState(() => new Date())
  const [j, setJ] = useState<Journal>(() => loadJournal(who))
  const [tab, setTab] = useState<Tab>('today')
  // The You page slides in over the tab it was opened from, and goes back to it
  const [you, setYou] = useState(false)
  /** The meals being made again over the You page: for these answers (a new pace, or calories past the meals), with the
      drift card's weight if that's where the change came from */
  const [remaking, setRemaking] = useState<{ at: Answers; start?: number } | null>(null)
  const [me, setMe] = useState(() => { try { return localStorage.getItem(NAME(who)) ?? '' } catch { return '' } })
  useEffect(() => {
    supabase?.auth.getSession().then(({ data }) => {
      const m = data.session?.user.user_metadata
      const name = String(m?.full_name ?? m?.name ?? '').trim()
      if (!name) return
      setMe(name)
      try { localStorage.setItem(NAME(who), name) } catch { /* ignore */ }
    }).catch(() => { /* the kept name, or the person icon */ })
  }, [who])
  const [sheet, setSheetRaw] = useState<SheetState | null>(null)
  const [closing, setClosing] = useState(false)
  const closeToken = useRef(0)
  const [fillKey, setFillKey] = useState<string | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [justLit, setJustLit] = useState<Set<string>>(() => new Set())
  // The first visit to Today gets a short tour, once
  const [tourDone, setTourDone] = useState(() => { try { return localStorage.getItem(TOUR) === '1' } catch { return true } })
  const endTour = useCallback(() => { setTourDone(true); try { localStorage.setItem(TOUR, '1') } catch { /* ignore */ } }, [])
  const [tourReady, setTourReady] = useState(false)
  useEffect(() => { const t = window.setTimeout(() => setTourReady(true), 700); return () => window.clearTimeout(t) }, [])
  const jRef = useRef(j)
  jRef.current = j
  // A toast never sits on top of a sheet's buttons: opening a sheet clears it
  const setSheet = (next: SheetState) => { closeToken.current++; setClosing(false); setToast(null); setSheetRaw(next) }

  // The clock moves every half minute and whenever the app comes back to the front
  useEffect(() => {
    const tick = () => setClock(new Date())
    const id = window.setInterval(tick, 30_000)
    const vis = () => { if (document.visibilityState === 'visible') tick() }
    document.addEventListener('visibilitychange', vis)
    window.addEventListener('focus', tick)
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', vis); window.removeEventListener('focus', tick) }
  }, [])

  // Swiping in from the left leaves "Filling in" or goes from Journey back to Today
  useSwipeNav({
    back: you ? undefined : fillKey ? () => setFillKey(null) : tab === 'journey' ? () => setTab('today') : undefined,
  })

  const today = todayKey(clock)
  const ctx = useMemo(() => makeCtx(a, j, today, minutesNow(clock)), [a, j, today, clock])
  const viewKey = fillKey ?? today
  // Anything logged on any day (a rest-day session only planned doesn't count). Undoing the only entry hides it again.
  const logged = useMemo(() => Object.values(j.days).some(d =>
    Object.keys(d.meals).length > 0 || waterOf(d, ctx.coach.waterUsual) > 0 || d.extras.length > 0 || d.walks.length > 0
    || (!!d.workout && d.workout.status !== 'planned')), [j, ctx.coach.waterUsual])

  // Filling in only works for yesterday; it ends when the day moves on
  useEffect(() => { if (fillKey && fillKey !== addDays(today, -1)) setFillKey(null) }, [fillKey, today])

  /* Saving: on the phone at once, then to the account (useJournalSync) */
  // After signing out nothing is written back to the phone, even by a sync that was already on its way
  const signedOut = useRef(false)
  const check = useRef(onCheck)
  check.current = onCheck
  const adopt = useCallback((next: Journal) => {
    if (signedOut.current) return
    // A log from a newer era: he started over on another device. Nothing is saved; the account says what to do.
    if ((next.era ?? 0) > (jRef.current.era ?? 0)) { void check.current(); return }
    saveJournal(who, next); jRef.current = next; setJ(next)
  }, [who])
  const synced = useCallback((account: Journal) => {
    if (signedOut.current) return
    try { localStorage.setItem(MARK(who), JSON.stringify(markOf(account, deviceId()))) } catch { /* ignore */ }
  }, [who])
  const { kick, flush } = useJournalSync(jRef, adopt, synced)
  // Once per account: the journey's start weight (the first weigh-in, or the setup weight) and the plan log's first entry.
  // That entry uses the corrected burn (burnOf, with the plan's training). The day maths used to leave training out of
  // burn, which was a bug, so days already past are judged once more with the right numbers. From then on a change
  // only counts from the day it's made.
  useEffect(() => {
    if (a.planLog?.length && a.startKg !== undefined) return
    onAnswers({ ...a, planLog: a.planLog?.length ? a.planLog : [entryOf(a, '')], startKg: a.startKg ?? firstWeight(jRef.current) ?? a.weight })
  }, [a, onAnswers])
  // Coming back to the front or online: the account is read first (deleted, or started over elsewhere), then answers
  // the account doesn't have yet go again
  const aRef = useRef(a)
  aRef.current = a
  useEffect(() => {
    const again = () => {
      if (document.visibilityState !== 'visible') return
      void check.current().then(fine => { if (fine && !signedOut.current && isUnsent(who)) void sendSetup(who, aRef.current) })
    }
    window.addEventListener('online', again)
    document.addEventListener('visibilitychange', again)
    return () => { window.removeEventListener('online', again); document.removeEventListener('visibilitychange', again) }
  }, [who])
  // Every change is stamped against what was there before, so it can be merged with other devices
  const store = useCallback((next: Journal) => { adopt(stampJournal(jRef.current, next)); kick() }, [adopt, kick])
  const lastAction = useRef(0)
  const commit = useCallback((next: Journal) => { lastAction.current = Date.now(); store(next) }, [store])
  /** One change to a day (fn), or to the whole log (whole). The toast's Undo puts the day back as it was. */
  const change = useCallback((key: string, fn: ((d: DayLog) => DayLog) | null, msg?: string | ToastMsg, whole?: (j: Journal) => Journal, onUndo?: () => void) => {
    const before = jRef.current.days[key]
    commit(whole ? whole(jRef.current) : withDay(jRef.current, key, fn!))
    if (msg) {
      const id = Date.now()
      const m = typeof msg === 'string' ? { text: msg } : msg
      setToast({
        id, ...m,
        undo: () => {
          const days = { ...jRef.current.days }
          if (before) days[key] = before
          else delete days[key]
          commit({ ...jRef.current, days })
          onUndo?.()
          setToast(null)
        },
      })
    }
  }, [commit])
  // Food saved before its calories were known gets finished here, quietly
  const sheetRef = useRef(sheet)
  sheetRef.current = sheet
  const onRead = useCallback((r: FoodRead) => {
    if (sheetRef.current) return   // never over a sheet's buttons; the tile has updated anyway
    setToast({ id: Date.now(), text: `${r.name ?? 'Food'} · ${kcalText(r.kcal)}`, icon: catOf(r.cat).icon, color: catOf(r.cat).color })
  }, [])
  // The week's plan lines, today's first, read ahead so crossing one out is instant
  const aheadLines = useMemo(() => {
    const out: string[] = []
    for (let i = 0; i < 7; i++) for (const m of planFor(a, addDays(today, i)).meals) out.push(...m.items)
    return out
  }, [a, today])
  // The open meal's plan lines are read first, with no gap, once per opening (useFoodQueue)
  const openKey = sheet?.kind === 'meal' ? `${sheet.key}:${sheet.id}` : ''
  const openLines = useMemo(() => {
    if (sheet?.kind !== 'meal') return []
    return planFor(a, sheet.key).meals.find(m => m.id === sheet.id)?.items ?? []
  }, [a, openKey])   // eslint-disable-line react-hooks/exhaustive-deps -- a new list for each opening
  useFoodQueue(jRef, store, onRead, aheadLines, openLines)
  // A crossed-out line settles on its share 8 seconds after his change: the tiles and the day update right then
  const [, setSettled] = useState(0)
  useEffect(() => {
    const now = Date.now()
    let next = Infinity
    for (const d of Object.values(j.days)) for (const m of Object.values(d.meals)) for (const r of m.rows ?? []) {
      if (r.plan && r.struck && r.kcal === undefined && !r.share && !r.pending?.stuck && r.struck + SLOW_MS > now) next = Math.min(next, r.struck + SLOW_MS)
    }
    if (next === Infinity) return
    const t = window.setTimeout(() => setSettled(n => n + 1), next - now + 50)
    return () => window.clearTimeout(t)
  }, [j])
  // Food added to a meal not logged yet, still being read when the app closed, carries on
  useEffect(() => { resumeReads(who) }, [who])
  // A number read for food in a meal not logged yet is remembered with its words (foods.ts)
  useEffect(() => {
    onLearn(rows => {
      const next = rows.reduce((j, r) => { const l = lessonOf(r, READER_VERSION); return l ? remember(j, l) : j }, jRef.current)
      if (next !== jRef.current) store(next)
    })
    return () => onLearn(null)
  }, [store])

  const light = useCallback((id: string) => {
    setJustLit(s => new Set(s).add(id))
    window.setTimeout(() => setJustLit(s => { const n = new Set(s); n.delete(id); return n }), 900)
  }, [])

  // Toasts leave after four seconds
  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(cur => (cur?.id === toast.id ? null : cur)), 5000)
    return () => window.clearTimeout(t)
  }, [toast])

  const at = () => minutesNow(new Date())

  /* Water, in ml. A tap adds his usual size; the Water sheet adds the others. */
  const drink = (key: string, ml: number, newUsual = false) => {
    const usual = ctx.coach.waterUsual, goal = ctx.coach.waterGoal
    const before = waterOf(dayLog(jRef.current, key), usual)
    if (before >= goal * 2) return   // past twice the goal, a tap is a slip
    const after = before + ml
    noteAdd(key, ml)
    change(key, d => addWater(d, ml), { text: addedText(ml, after, goal, newUsual), water: after / goal }, undefined, () => forgetLast(key))
    if (before < goal && after >= goal) light(`${key}:water`)
  }
  // Days from before water went by size get their size written once, so changing the usual never changes them
  useEffect(() => {
    const fixed = fixSizes(j, ctx.coach.waterUsual)
    if (fixed) store(fixed)
  }, [j, ctx.coach.waterUsual, store])
  const mealOf = (key: string, id: string) => evalDay(ctx, key).plan.meals.find(m => m.id === id)
  const mealName = (key: string, id: string) => shortName(mealOf(key, id)?.name ?? 'Meal')
  const mealIcon = (key: string, id: string) => {
    const m = mealOf(key, id)
    return m ? { icon: m.icon as ArtName, color: MEAL_COLOR[m.icon] } : {}
  }

  /* Meals */
  const logAt = (key: string, id: string) => (key === today ? at() : mealOf(key, id)?.time ?? at())
  /** Logs a meal from its rows. The meal's draft goes; the toast's Undo brings both back. */
  const logMeal = (key: string, id: string, v: { rows: MealLog['rows']; planOff: boolean }, plain: boolean) => {
    const m = mealOf(key, id)
    if (!m) return
    const draft = getDraft(who, key, id)
    handOver(v.rows ?? [])
    // He never waits for the reader: rows still being read are logged as they are, and fill in by themselves
    const reading = mealTotal({ rows: withKept(v.rows ?? [], jRef.current.itemKcal), planOff: v.planOff, planKcal: m.kcal }).calculating > 0
    const text = reading ? 'Logged. Calculating calories.' : plain ? `${mealName(key, id)} marked as eaten` : `${mealName(key, id)} logged`
    change(key, null, { text, ...mealIcon(key, id) }, j0 => {
      const linked = linkStruck(j0, { rows: v.rows ?? [], planOff: v.planOff })
      const meal: MealLog = { status: 'done', at: logAt(key, id), planKcal: m.kcal, rows: linked.rows, ...(v.planOff ? { planOff: true as const } : {}) }
      return withDay(linked.j, key, d => ({ ...d, meals: { ...d.meals, [id]: meal } }))
    }, () => { if (draft) putDraft(who, key, id, draft) })
    putDraft(who, key, id, null)
    light(`${key}:${id}`)
  }
  /** Ate this, as planned: a hold, or "Yes, as planned" at night. */
  const mealDone = (key: string, id: string) => {
    const m = mealOf(key, id)
    if (m) logMeal(key, id, { rows: plannedRows(m), planOff: false }, true)
  }
  /** A logged meal changed in its sheet: saved straight away. Old logs are written in the new shape from here on. */
  const saveMeal = (key: string, id: string, v: { rows: MealLog['rows']; planOff: boolean }) => {
    const m = mealOf(key, id)
    const l = dayLog(jRef.current, key).meals[id]
    if (!m || !l) return
    const linked = linkStruck(jRef.current, { rows: v.rows ?? [], planOff: v.planOff })
    const meal: MealLog = {
      status: 'done', at: l.at, planKcal: l.planKcal ?? m.kcal, rows: linked.rows,
      ...(v.planOff ? { planOff: true as const } : {}), ...(l.gone ? { gone: l.gone } : {}),
    }
    commit(withDay(linked.j, key, d => ({ ...d, meals: { ...d.meals, [id]: meal } })))
  }
  const mealClear = (key: string, id: string, msg?: ToastMsg) => change(key, d => { const meals = { ...d.meals }; delete meals[id]; return { ...d, meals } }, msg)
  const mealSkip = (key: string, id: string) => {
    putDraft(who, key, id, null)
    change(key, d => ({ ...d, meals: { ...d.meals, [id]: { status: 'skip', at: at() } } }), { text: `${mealName(key, id)} skipped`, ...mealIcon(key, id) })
  }
  /** A read kept in the log (a meal's row, an old meal, an extra, a plan line) tries again from the start (see useFoodQueue). */
  const retryById = (id: string) => {
    const next = patchPending(jRef.current, id, n => {
      const was = n.pending!
      return { ...n, pending: { id: was.id, since: Date.now(), ...(was.voice ? { voice: true } : {}), ...(was.by ? { by: was.by } : {}) } }
    })
    if (next) commit(next)
  }
  const mealAct = (key: string, id: string): MealActions => ({
    log: (v, plain) => { logMeal(key, id, v, plain); close() },
    skip: () => { mealSkip(key, id); close() },
    save: v => saveMeal(key, id, v),
    undo: () => { mealClear(key, id, { text: `${mealName(key, id)} log removed`, ...mealIcon(key, id) }); close() },
    askKcal: text => commit(askItemKcal(jRef.current, text)),
    retry: retryById,
    learn: (rows, words = []) => {
      let next = rows.reduce((j, r) => { const l = lessonOf(r); return l ? remember(j, l) : j }, jRef.current)
      for (const w of words) next = used(next, w, id)
      if (next !== jRef.current) store(next)
    },
    current: () => {
      const m = mealOf(key, id)
      const l = dayLog(jRef.current, key).meals[id]
      if (!m || !l || l.status === 'skip') return null
      const v = readMeal(m, l)
      return { rows: v.rows, planOff: v.planOff }
    },
  })
  /* Extras: a meal with no plan, every change saved straight away */
  const extrasAct: ExtrasActions = { current: () => jRef.current, save: commit, retry: retryById, at }
  /** Opens the Extras sheet. Extras saved before they had ids get them first, so each row can be changed. */
  const openExtras = (key: string, s: { adding?: boolean; index?: number }) => {
    const d = dayLog(jRef.current, key)
    let extras = d.extras
    if (extras.some(x => !x.id)) {
      extras = extras.map(x => (x.id ? x : { ...x, id: newId() }))
      commit(withDay(jRef.current, key, day => ({ ...day, extras })))
    }
    const focus = s.index !== undefined ? extras[s.index]?.id : undefined
    setSheet({ kind: 'extras', key, ...(s.adding ? { adding: true } : {}), ...(focus ? { focus } : {}) })
  }
  /** Can I eat this: "I'll eat it" adds it to today's extras */
  const eat = (a: AskAnswer) => {
    commit(eatAsked(jRef.current, today, a, at()))
    close()
    setToast({ id: Date.now(), text: `${cap(a.words)} · ${kcalText(a.kcal, a.own)}`, icon: catOf(a.cat ?? 'other').icon, color: catOf(a.cat ?? 'other').color })
    // Bring the new tile into view, so he sees where it went
    window.setTimeout(() => { const el = document.querySelector('.home__scroll'); el?.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }) }, 260)
  }

  const dismiss = (key: string, id: string) => change(key, d => ({ ...d, dismissed: [...(d.dismissed ?? []), id] }))

  /* Workout */
  const workoutName = (key: string) => {
    const e = evalDay(ctx, key)
    if (e.plan.workout) return e.plan.workout.name
    const m = e.log.workout?.makeupFor
    return m ? evalDay(ctx, m).plan.workout?.name ?? 'Workout' : 'Extra session'
  }
  const workoutSet = (key: string, status: 'done' | 'skip' | 'excused' | 'planned' | null, toastText?: string) => {
    change(key, d => {
      if (!status) { const rest = { ...d }; delete rest.workout; return rest }
      return { ...d, workout: { ...(d.workout ?? {}), status, at: status === 'done' ? at() : d.workout?.at } }
    }, toastText ? { text: toastText, icon: 'barbell', color: ICON.workout } : undefined)
    if (status === 'done') light(`${key}:workout`)
    if (status === 'done' && key === today) askLifts()
  }

  /** After a workout is marked done, while the open tape check has no lifts: its sheet at the lifts step, once a day.
      Opened over the done toast (which keeps its undo), once the sheet that marked it has closed. */
  const askLifts = () => {
    const c = openCheck(ctx.a, jRef.current, today)
    if (!c?.missing.includes('lifts')) return
    try {
      if (localStorage.getItem(LIFTS_ASKED) === today) return
      localStorage.setItem(LIFTS_ASKED, today)
    } catch { /* no storage: asked anyway */ }
    window.setTimeout(() => {
      closeToken.current++
      setClosing(false)
      setSheetRaw({ kind: 'tape', open: { from: 'workout', key: c.key } })
    }, 450)
  }

  const act = {
    // Tap always opens the meal. Hold logs it as planned; on a meal already answered it just opens it.
    mealTap: (id: string) => setSheet({ kind: 'meal', key: viewKey, id }),
    mealHold: (id: string) => {
      if (dayLog(jRef.current, viewKey).meals[id]) setSheet({ kind: 'meal', key: viewKey, id })
      else mealDone(viewKey, id)
    },
    workoutTap: () => {
      const e = evalDay(ctx, viewKey)
      const w = e.log.workout
      if (e.plan.workout) {
        if (!w) workoutSet(viewKey, 'done', `${workoutName(viewKey)} done`)
        else if (w.status === 'done') workoutSet(viewKey, null)
        else setSheet({ kind: 'workout', key: viewKey })
      } else {
        if (!w) setSheet({ kind: 'rest', key: viewKey })
        else if (w.status === 'planned') workoutSet(viewKey, 'done', `${workoutName(viewKey)} done`)
        else if (w.status === 'done') workoutSet(viewKey, 'planned')
      }
    },
    workoutHold: () => {
      const e = evalDay(ctx, viewKey)
      if (!e.plan.workout && !e.log.workout) setSheet({ kind: 'rest', key: viewKey })
      else setSheet({ kind: 'workout', key: viewKey })
    },
    waterTap: () => drink(viewKey, ctx.coach.waterUsual),
    waterHold: () => setSheet({ kind: 'water', key: viewKey }),
    dayTap: (key: string) => setSheet({ kind: 'day', key }),
    exitFill: () => navigate('back', () => setFillKey(null)),
    openJourney: () => navigate('forward', () => setTab('journey')),
    youOpen: () => openYou(),
    extraOpen: (index: number) => openExtras(viewKey, { index }),
    weighOpen: () => setSheet({ kind: 'weight', due: weighCard(ctx.j, ctx.today, ctx.a.weighIn ?? 'mon') ?? undefined }),
    tapeOpen: () => {
      const c = openCheck(ctx.a, jRef.current, ctx.today)
      if (c) setSheet({ kind: 'tape', open: { from: 'check', key: c.key } })
    },
  }

  /* The night question, and the morning after. Only when nothing else is open. */
  useEffect(() => {
    if (sheet || fillKey || tab !== 'today' || you || !tourDone) return
    // Never interrupt someone who is busy logging: wait until they've been still for a few seconds
    const wait = Math.max(900, 6000 - (Date.now() - lastAction.current))
    const t = window.setTimeout(() => {
      const ask = (key: string, onlyPast: boolean): SheetState | null => {
        if (key < ctx.j.start) return null
        const e = evalDay(ctx, key)
        const dismissed = e.log.dismissed ?? []
        if (key !== today && !e.anyLogged) return null   // an empty day is filled in from its sheet, not asked meal by meal
        const meal = e.plan.meals.find(m => !e.log.meals[m.id] && !dismissed.includes(m.id) && (!onlyPast || m.time <= ctx.now))
        if (meal) return { kind: 'night', key, mealId: meal.id }
        if (e.plan.workout && !e.log.workout && !dismissed.includes('workout') && (!onlyPast || e.plan.workout.time + 60 <= ctx.now)) return { kind: 'night', key }
        return null
      }
      const yest = addDays(today, -1)
      const next = ask(yest, false) ?? (ctx.now >= ctx.coach.sleep - 30 ? ask(today, true) : null)
      if (next) setSheet(next)
    }, wait)
    return () => window.clearTimeout(t)
  }, [ctx, sheet, fillKey, tab, you, today, tourDone])

  // Closing slides the sheet away first; opening another sheet cancels that
  function tourSteps(): TourStep[] {
    const e = evalDay(ctx, today)
    return [
      { target: '.weekcard', radius: 26, title: 'Your week', line: 'Each square is a day. Tap one to see how it went.' },
      { target: '.meals .tile', radius: 22, title: 'Your meals', line: 'Tap a meal to open it. Hold to log it as planned.' },
      e.plan.workout
        ? { target: '.pair .tile:first-child', radius: 22, title: 'Your workout', line: 'Trained? Tap it. Hold it for more options.' }
        : { target: '.pair .tile:first-child', radius: 22, title: 'Rest days', line: 'No gym today. Tap it if you feel like training.' },
      { target: '.pair .tile:nth-child(2)', radius: 22, title: 'Water', line: `Tap it when you finish a ${sizeWord(a.container)}. Hold it for other sizes.` },
      { target: '.nav__add', radius: 30, title: 'Ate something extra?', line: 'Add it here. You can also ask before you eat.' },
    ]
  }

  /* You */
  const openYou = () => navigate('forward', () => setYou(true))
  const trend = trendOf(j, a.weighIn ?? 'mon')
  const nowKg = trend.now ?? latestWeight(j) ?? a.weight
  const drift = driftOf(a.weight, trend.now)
  async function sendFeedback(text: string): Promise<boolean> {
    if (!supabase || navigator.onLine === false) return false
    try {
      const { error } = await supabase.from('feedback').insert({ message: text, app_version: __VERSION__ })
      if (error) { console.error('Feedback not sent:', error); return false }
    } catch (e) { console.error('Feedback not sent:', e); return false }
    close()
    setToast({ id: Date.now(), text: 'Sent. Thank you.' })
    return true
  }
  async function signOutNow() {
    signedOut.current = true
    try { await supabase?.auth.signOut({ scope: 'local' }) } catch { /* the phone forgets the session either way */ }
    forgetPerson(who, forgetVoice)
    onSignOut()
  }
  /** A copy of his plan and log, to keep */
  const download = () => void shareOrDownload(exportData(a, jRef.current, who, __VERSION__))
  /** Start over: the account first; nothing old is written back once it has begun */
  const eraseAll = async (): Promise<string | null> => {
    if (!supabase) return "Couldn't start over. Nothing was erased."
    const sb = supabase
    signedOut.current = true
    const r = await startOver(who, { updateUser: data => sb.auth.updateUser({ data }), sync: syncJournal, forgetVoice })
    if (!r.ok) { signedOut.current = false; return r.message }
    onStartedOver()
    return null
  }
  const deleteNow = async (): Promise<string | null> => {
    if (!supabase) return "Couldn't delete your account. Nothing was deleted."
    const sb = supabase
    signedOut.current = true
    const r = await deleteAccount(who, {
      rpc: async () => sb.rpc('delete_my_account'),
      signOut: () => sb.auth.signOut({ scope: 'local' }),
      forgetVoice,
    })
    if (!r.ok) { signedOut.current = false; return r.message }
    onSignOut('Your account is deleted.')
    return null
  }
  /** Send everything now and wait for it (up to 5 seconds). Out when the account has it all; otherwise say what would be lost. */
  const [signingOut, setSigningOut] = useState(false)
  const signOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    const n = await saveBeforeSignOut(
      [() => (isUnsent(who) ? sendSetup(who, aRef.current) : Promise.resolve(true)), flush],
      () => unsavedCount(jRef.current, readMark(who), deviceId(), isUnsent(who)),
    )
    if (n > 0) { setSigningOut(false); setSheet({ kind: 'signout', n }) }
    else void signOutNow()
  }
  /** Saving an answer: straight away when no plan number moves; otherwise the confirm sheet first.
      start: the drift card's number, which is the weigh-in trend itself and never becomes a weigh-in. */
  const saveAnswer = (row: RowId, patch: Partial<Answers>, start?: number) => {
    const next = nextAnswers(row, patch)
    if (planMoves(a, next).length) setSheet({ kind: 'you-confirm', row, patch, start })
    else finishSave(next, start)
  }
  /** Continue on the finish question: the same answer again changes nothing (saved as the other rows are when nothing
      moves); a new one shows "Your new finish" before anything is saved */
  const continueFinish = (patch: Partial<Answers>) => {
    if (sameFinishAnswer(a, patch)) finishSave(a)
    else setSheet({ kind: 'you-finish', patch })
  }
  /** Continue on "Your pace": the same pace changes nothing; a new one asks first, then makes the plan again */
  const continuePace = (pace: Pace | undefined) => {
    if (samePace(a, pace)) finishSave(a)
    else setSheet({ kind: 'you-pace-confirm', pace: pace! })
  }
  /** The answers after a change. A new finish question works the promise out again (pick mode: a new date and goal weight). */
  const nextAnswers = (row: RowId, patch: Partial<Answers>) => {
    const next = applyAnswers(a, patch)
    return row === 'date' ? withFinish(next, today) : next
  }
  const finishSave = (next: Answers, start?: number) => {
    const text = savedToast(a, next)
    // With weigh-ins, a new weight is also today's weigh-in (replacing one already logged today), so Now follows it
    if (next.weight !== a.weight && start === undefined && Object.keys(jRef.current.weights ?? {}).length) {
      commit(withWeight(jRef.current, today, next.weight))
    }
    onAnswers(next)
    close()
    setToast({ id: Date.now(), text })
  }

  const close = () => {
    const token = ++closeToken.current
    setClosing(true)
    window.setTimeout(() => { if (closeToken.current === token) { setSheetRaw(null); setClosing(false) } }, 200)
  }

  function renderSheet() {
    if (!sheet) return null
    switch (sheet.kind) {
      case 'meal':
        return <MealSheet key={`${sheet.key}:${sheet.id}`} ctx={ctx} who={who} dayKey={sheet.key} mealId={sheet.id}
          onClose={close} act={mealAct(sheet.key, sheet.id)} />
      case 'extras':
        return <ExtrasSheet j={j} dayKey={sheet.key} adding={sheet.adding} focus={sheet.focus} act={extrasAct}
          onClose={reading => {
            close()
            if (reading) setToast({ id: Date.now(), text: 'Logged. Calculating calories.', icon: 'cookie', color: ICON.extra })
          }} />
      case 'ask':
        return <AskSheet ctx={ctx} onClose={close} onAnswer={a => store(rememberAsked(jRef.current, a))} onEat={eat} />
      case 'workout': {
        const e = evalDay(ctx, sheet.key)
        if (!e.plan.workout) {
          return (
            <Sheet onClose={close} label="Back to a rest day?">
              <SheetHead icon={<Art name="zzz" color={ICON.rest} size={40} />} title="Back to a rest day?" line={e.log.workout?.status === 'done' ? 'This removes the session you logged.' : 'No session today, then.'} />
              <MainButton onClick={() => { workoutSet(sheet.key, null); close() }}>Yes, rest today</MainButton>
              <QuietLink onClick={close}>Cancel</QuietLink>
            </Sheet>
          )
        }
        return <WorkoutSheet ctx={ctx} dayKey={sheet.key} onClose={close}
          onDone={() => { workoutSet(sheet.key, 'done', `${workoutName(sheet.key)} done`); close() }}
          onSkip={() => { workoutSet(sheet.key, 'skip', `${workoutName(sheet.key)} skipped`); close() }}
          onExcuse={() => { workoutSet(sheet.key, 'excused', 'Marked as not feeling well'); close() }}
          onUndo={() => { workoutSet(sheet.key, null); close() }} />
      }
      case 'rest': {
        const owed = sheet.key === today ? owedWorkout(ctx) : null
        return <RestSheet owed={owed} onClose={close} onYes={() => {
          change(sheet.key, d => ({ ...d, workout: owed ? { status: 'planned', makeupFor: owed.key } : { status: 'planned' } }))
          close()
        }} />
      }
      case 'water': {
        const key = sheet.key
        const usual = ctx.coach.waterUsual
        return <WaterSheet ml={waterOf(dayLog(j, key), usual)} goal={ctx.coach.waterGoal} usual={a.container ?? 'glass'} onClose={close}
          onAdd={c => {
            const now = a.container ?? 'glass'
            if (c !== now) {
              // Old days keep the size they had: it's written down before the usual changes
              const fixed = fixSizes(jRef.current, usual)
              if (fixed) store(fixed)
              onAnswers({ ...a, container: c })
            }
            close()
            drink(key, usualMl(c), c !== now)
          }}
          onRemove={() => {
            const ml = takeLast(key, usual)
            change(key, d => removeWater(d, ml, usual))
            close()
          }}
          />
      }
      case 'weight': {
        const title = sheet.due === 'due' ? 'Weigh-in morning' : sheet.due === 'missed' ? 'Weigh in today' : 'Log weight'
        return <WeightSheet title={title} line={sheet.due ? 'Before breakfast, after the loo.' : 'Today\'s weight.'}
          start={latestWeight(j) ?? a.weight} last={lastBefore(j, today)} onClose={close}
          onSave={kg => {
            // One weight per date: saving again today replaces it
            commit(withWeight(jRef.current, today, kg))
            close()
            setToast({ id: Date.now(), text: `Saved ${fmtKg(kg)} kg.` })
          }} />
      }
      case 'tape':
        return <TapeSheet key={`${sheet.open.from}:${sheet.open.key}`} a={a} j={j} today={today} open={sheet.open} onClose={close}
          onSave={change => commit(change(jRef.current))} />
      case 'you-edit':
        return <EditSheet key={sheet.row} a={a} id={sheet.row} start={sheet.start} keep={sheet.keep} nowKg={nowKg} onClose={close}
          onSave={patch => (sheet.row === 'date' ? continueFinish(patch) : saveAnswer(sheet.row, patch, sheet.start))} />
      case 'you-finish':
        return <FinishSheet a={a} next={nextAnswers('date', sheet.patch)} today={today} onClose={close}
          onSave={() => saveAnswer('date', sheet.patch)} />
      case 'you-confirm': {
        const { row, patch, start } = sheet
        return <ConfirmSheet a={a} next={nextAnswers(row, patch)} id={row} onClose={close}
          onUpdate={() => {
            // Calories that moved past the meals make them again first; otherwise it saves straight away
            const next = nextAnswers(row, patch)
            if (remakeNeeded(a, next, today)) { setRemaking({ at: next, start }); close() }
            else finishSave(next, start)
          }} onCancel={() => setSheet({ kind: 'you-edit', row, keep: patch, start })} />
      }
      case 'you-pace':
        return <PaceSheet a={a} today={today} onClose={close} onContinue={continuePace} />
      case 'you-pace-confirm': {
        const next = paceAnswers(a, sheet.pace, today)
        return <ConfirmSheet a={a} next={next} id="pace" rows={paceConfirmRows(a, next, today)} onClose={close}
          onUpdate={() => { setRemaking({ at: next }); close() }} onCancel={close} />
      }
      case 'you-why':
        return <WhySheet a={a} tile={sheet.tile} onClose={close} onRow={row => setSheet(row === 'pace' ? { kind: 'you-pace' } : { kind: 'you-edit', row })} />
      case 'feedback':
        return <FeedbackSheet onClose={close} onSend={sendFeedback} />
      case 'signout':
        return <SignOutSheet n={sheet.n} onClose={close} onSignOut={() => void signOutNow()} />
      case 'start-over':
        return <StartOverSheet onClose={close} onErase={eraseAll} onDownload={download} />
      case 'delete':
        return <DeleteSheet onClose={close} onDelete={deleteNow} onDownload={download} />
      case 'day':
        return <DaySheet ctx={ctx} dayKey={sheet.key} onClose={close}
          onWalk={() => setSheet({ kind: 'walk', key: sheet.key })}
          onNeeds={spot => ('meal' in spot ? setSheet({ kind: 'meal', key: sheet.key, id: spot.meal }) : openExtras(sheet.key, { index: spot.extra }))}
          onFill={() => { const k = sheet.key; setSheetRaw(null); setClosing(false); navigate('forward', () => { setFillKey(k); setTab('today') }) }} />
      case 'week':
        return <WeekSheet ctx={ctx} monday={sheet.monday} onClose={close} onDay={key => setSheet({ kind: 'day', key })} />
      case 'walk':
        return <WalkSheet ctx={ctx} dayKey={sheet.key} onClose={close}
          onLog={min => { change(sheet.key, d => ({ ...d, walks: [...d.walks, { min, at: at() }] }), { text: `${min} min walk logged`, icon: 'sneaker-move', color: ICON.walk }); close() }} />
      case 'plus':
        return <PlusSheet onClose={close} onExtra={() => openExtras(today, { adding: true })} onAsk={() => setSheet({ kind: 'ask' })} />
      case 'night': {
        const key = sheet.key, id = sheet.mealId
        return <NightSheet ctx={ctx} dayKey={key} mealId={id} onClose={() => { dismiss(key, id ?? 'workout'); close() }}
          onAte={() => { if (id) mealDone(key, id); close() }}
          onDifferent={() => id && setSheet({ kind: 'meal', key, id })}
          onSkip={() => { if (id) mealSkip(key, id); close() }}
          onLater={() => { dismiss(key, id ?? 'workout'); close() }}
          onTrained={() => { workoutSet(key, 'done', `${workoutName(key)} done`); close() }}
          onSkipWorkout={() => { workoutSet(key, 'skip', `${workoutName(key)} skipped`); close() }}
          onUnwell={() => { workoutSet(key, 'excused', 'Marked as not feeling well'); close() }} />
      }
    }
  }

  return (
    <main className="home">
      <div className="home__scroll">
        {tab === 'today' && !fillKey && tourDone && <InstallCard logged={logged} />}
        {tab === 'today'
          ? <TodayView ctx={ctx} viewKey={viewKey} fill={!!fillKey} justLit={justLit} act={act} me={me} />
          : <JourneyView ctx={ctx} me={me} onYou={openYou} onWeek={monday => setSheet({ kind: 'week', monday })} onWeight={() => setSheet({ kind: 'weight' })}
            onTape={act.tapeOpen} onTapeResult={key => setSheet({ kind: 'tape', open: { from: 'result', key } })} />}
      </div>

      {you && (
        <div className="you-page">
          <YouView a={a} name={me} drift={drift} signingOut={signingOut} onBack={() => setYou(false)}
            onRow={row => setSheet(row === 'pace' ? { kind: 'you-pace' } : { kind: 'you-edit', row })} onTile={tile => setSheet({ kind: 'you-why', tile })}
            onDrift={kg => setSheet({ kind: 'you-edit', row: 'weight', start: kg })}
            onFeedback={() => setSheet({ kind: 'feedback' })} onSignOut={() => void signOut()}
            onStartOver={() => setSheet({ kind: 'start-over' })} onDelete={() => setSheet({ kind: 'delete' })} />
        </div>
      )}
      {you && remaking && (
        <RemakeLayer at={remaking.at}
          onDone={next => { const start = remaking.start; setRemaking(null); finishSave(next, start) }} onBack={() => setRemaking(null)} />
      )}

      <nav className="nav" aria-label="Main">
        <button className={`nav__item ${tab === 'today' ? 'is-on' : ''}`} aria-label="Today" aria-current={tab === 'today' ? 'page' : undefined} onClick={() => { setTab('today') }}>
          <Art name="home" color={tab === 'today' ? NAV.on : NAV.off} size={28} />
        </button>
        <button className="nav__add" aria-label="Add food or ask before you eat" onClick={() => setSheet({ kind: 'plus' })}>
          <Coin width={76} />
        </button>
        <button className={`nav__item ${tab === 'journey' ? 'is-on' : ''}`} aria-label="Journey" aria-current={tab === 'journey' ? 'page' : undefined} onClick={() => { setTab('journey'); setFillKey(null) }}>
          <Flag size={30} color={tab === 'journey' ? NAV.on : NAV.off} />
        </button>
      </nav>

      <div className={`sheets ${closing ? 'is-closing' : ''}`}>{renderSheet()}</div>

      {!tourDone && tourReady && tab === 'today' && !you && !fillKey && !sheet && <Tour steps={tourSteps()} onDone={endTour} />}

      {toast && (
        <div className="toast" role="status" key={toast.id}>
          {toast.water !== undefined ? <WaterDrop level={toast.water} size={22} />
            : toast.icon ? <Art name={toast.icon} color={toast.color ?? ICON.accent} size={22} />
            : <Check size={14} color={ICON.accent} />}
          <span className="toast__text">{toast.text}</span>
          {toast.undo && <button onClick={toast.undo}>Undo</button>}
        </div>
      )}
    </main>
  )
}
