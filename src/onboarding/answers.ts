/*
  Setup answers. Kept on the phone (localStorage) while the user answers,
  so closing the app mid-way loses nothing. Saved to the account after sign-up.
*/

import type { PlanDetail } from '../lib/readPlan'

export type Path = 'build' | 'own'
export type Goal = 'lose' | 'recomp' | 'muscle' | 'steady' | 'better'
export type Sex = 'male' | 'female' | 'unsaid'
export type Workday = 'sitting' | 'mix' | 'feet'
export type Steps = 'low' | 'some' | 'good' | 'lots'
export type Workouts = 'none' | 'some' | 'regular' | 'lots'
export type WorkoutType = 'weights' | 'home' | 'cardio' | 'yoga' | 'sport'
export type Variety = 'same' | 'rotate' | 'varies'
export type Cook = 'me' | 'family' | 'tiffin' | 'order' | 'out'
export type Diet = 'veg' | 'egg' | 'nonveg' | 'vegan'
export type Container = 'glass' | 'small' | 'sipper' | 'big'
export type Health = 'pregnant' | 'diabetes' | 'bp' | 'thyroid' | 'pcos' | 'kidney' | 'eating' | 'none'
export type Experience = 'new' | 'back' | 'regular'
export type Pace = 'easy' | 'steady' | 'hard'
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

/** The day maths' numbers from one date on. Saved with the answers, so a change counts from that day, never backwards. */
export interface PlanEntry {
  from: string          // yyyy-mm-dd it took effect; '' for the first entry, which covers every day before the next
  burn: number          // what he burns on a usual day (burnOf), rounded to 10
  target: number        // calories a day
  unit: number          // calories in one day of progress
  workoutKcal: number   // one session
  walkPerMin: number    // a minute of brisk walking
  days: Weekday[]       // the workout weekdays
}

export interface Answers {
  path?: Path
  goal?: Goal
  sex?: Sex
  age: number
  height: number   // cm, always stored in cm
  heightUnit: 'cm' | 'ft'
  weight: number   // kg
  target?: number  // kg
  workday?: Workday
  wake: number     // minutes after midnight
  sleep: number
  workStart: number
  workEnd: number
  gymTime: number
  byDate?: string  // the finish: his own date (dateMode 'fixed'), or the one the app picked ('pick'). yyyy-mm-dd
  dateMode?: 'fixed' | 'pick'   // working towards a real date, or the app picks. None saved: a date he gave counts as fixed
  waist: number    // cm, always stored in cm
  waistUnit: 'in' | 'cm'
  waistKnown?: boolean   // false: no tape to measure it. Anything that reads the waist leaves it out
  experience?: Experience
  steps?: Steps
  workouts?: Workouts
  workoutTypes: WorkoutType[]
  cooks: Cook[]
  variety?: Variety
  diet?: Diet
  skips: string[]
  container?: Container
  health: Health[]
  notes: string
  // "I have my own plan"
  myCalories: number
  myProtein: number
  myWorkoutDays?: number
  myNumbersSet?: boolean   // calories and protein came from the plan or were typed in
  planPicked?: number      // files chosen on the upload screen, not read yet
  myWater: number  // containers a day
  myWaterMl?: number         // from an uploaded plan, turned into containers once we know which
  planSource?: 'upload' | 'type' | 'make'   // make: the app builds it from their answers
  planMadeFor?: string                      // the answers a made plan came from, so a change makes a new one
  planFound?: { summary?: string; estimated: boolean; found: string[] }
  planDetail?: PlanDetail   // meals, rules and workout week as written on the plan
  pace?: Pace               // how hard they want to go. Changeable any time.
  weighIn?: Weekday
  startKg?: number          // the weight at the start of the journey: saved once, never moved by a later change
  planLog?: PlanEntry[]     // the day maths' numbers by date, oldest first
}

export const defaultAnswers: Answers = {
  path: 'own',     // first version is for people who bring a plan
  age: 28,
  height: 170,
  heightUnit: 'cm',
  weight: 70,
  wake: 7 * 60,
  sleep: 23 * 60,
  workStart: 10 * 60,
  workEnd: 19 * 60,
  gymTime: 7 * 60,
  waist: 86,
  waistUnit: 'in',
  workoutTypes: [],
  cooks: [],
  skips: [],
  health: [],
  notes: '',
  myCalories: 2000,
  myProtein: 100,
  myWater: 8,
}

const KEY = 'disc.setup.v3'  // v3: journey setup, 3 Dec. Older saved answers are ignored

export function loadAnswers(): { answers: Answers; step: number } {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const saved = JSON.parse(raw)
      return { answers: { ...defaultAnswers, ...saved.answers }, step: saved.step ?? 0 }
    }
  } catch { /* fresh start */ }
  return { answers: { ...defaultAnswers }, step: 0 }
}

export function saveAnswers(answers: Answers, step: number): void {
  try { localStorage.setItem(KEY, JSON.stringify({ answers, step })) } catch { /* private mode */ }
}

export function clearAnswers(): void {
  try { localStorage.removeItem(KEY); localStorage.removeItem('disc.setup.furthest') } catch { /* ignore */ }
}

export const containerMl: Record<Container, number> = { glass: 250, small: 500, sipper: 750, big: 1000 }
export const containerName: Record<Container, [string, string]> = {
  glass: ['glass', 'glasses'],
  small: ['bottle', 'bottles'],
  sipper: ['bottle', 'bottles'],
  big: ['bottle', 'bottles'],
}

/** BMI from kg and cm. Used only for safety limits, never shown as a judgement. */
export const bmi = (kg: number, cm: number) => kg / (cm / 100) ** 2
/** The lowest weight we'll help anyone aim for: BMI 18.5 at their height. */
export const lowestHealthy = (cm: number) => Math.ceil(18.5 * (cm / 100) ** 2)
