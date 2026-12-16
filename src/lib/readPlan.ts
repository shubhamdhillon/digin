/* Sends plan photos or a PDF to /api/read-plan and returns what the plan says. */

export type Anchor = 'before-gym' | 'after-gym' | 'morning' | 'midday' | 'afternoon' | 'evening' | 'night' | 'unknown'
export type Range = [low: number, high: number]

export interface PlanMeal {
  name: string
  anchor: Anchor
  time?: string        // HH:MM, only when the plan gives a clock time
  items: string[]
  calories?: Range
  protein?: Range
  estimated: boolean   // the plan gave no number for this meal, so it's our estimate
  soft: boolean        // portion depends on someone else's cooking (canteen, mess, tiffin)
  options: string[]
  restDay?: string     // what changes on rest days
}
export interface PlanWorkoutDay { day: 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'; focus?: string; rest: boolean; exercises?: string[] }

/** Everything read off the plan, kept as written so the app can check it and show it back. */
export interface PlanDetail {
  caloriesRange?: Range
  proteinRange?: Range
  meals: PlanMeal[]
  rules: string[]
  workout: PlanWorkoutDay[]
}

export interface ReadPlanResult extends PlanDetail {
  notAPlan: boolean
  calories?: number
  protein?: number
  estimated: boolean
  workoutDays?: number
  waterMl?: number
  summary?: string
}

export const MAX_PLAN_FILES = 3

const MAX_PDF = 4 * 1024 * 1024

/** Shrinks a photo to at most 1600px on its long side, so it uploads fast on mobile data. */
async function shrinkImage(file: File): Promise<{ data: string; mimeType: string }> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const url = canvas.toDataURL('image/jpeg', 0.85)
  return { data: url.split(',')[1], mimeType: 'image/jpeg' }
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1])
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
}

export class ReadPlanError extends Error {}

async function toPayload(file: File): Promise<{ data: string; mimeType: string }> {
  if (file.type === 'application/pdf') {
    if (file.size > MAX_PDF) throw new ReadPlanError("That PDF is a bit big. Try a photo of the page with your numbers instead.")
    return { data: await toBase64(file), mimeType: 'application/pdf' }
  }
  if (file.type.startsWith('image/')) {
    try { return await shrinkImage(file) }
    catch { throw new ReadPlanError("Couldn't open that photo. Try a screenshot or a different picture.") }
  }
  throw new ReadPlanError('Dig In can read photos and PDFs. Try one of those?')
}

/** A plan can be more than one screenshot, e.g. the diet and the workout week. */
export async function readPlan(files: File[]): Promise<ReadPlanResult> {
  if (files.length > MAX_PLAN_FILES) throw new ReadPlanError(`That's a lot of pages. Pick up to ${MAX_PLAN_FILES} that show your meals and workouts.`)
  const payload = { files: await Promise.all(files.map(toPayload)) }

  let res: Response
  try {
    res = await fetch('/api/read-plan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
  } catch {
    throw new ReadPlanError(navigator.onLine === false ? "You're offline. Try again once you're back." : "That didn't go through. Try again.")
  }
  if (!res.ok) {
    const { error } = await res.json().catch(() => ({ error: '' }))
    throw new ReadPlanError(
      error === 'busy' ? "We're getting a lot of plans right now. Try again in a minute, or type the numbers in."
      : error === 'too-big' ? 'That file is a bit big. Try a photo of the page with your numbers instead.'
      : error === 'not-set-up' ? "Reading plans isn't switched on in this version yet. Type the numbers in for now."
      : "We couldn't read that one. Try a clearer photo, or type the numbers in.",
    )
  }
  return res.json()
}
