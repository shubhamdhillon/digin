import { ApiError, GoogleGenAI, ThinkingLevel, Type } from '@google/genai'

/*
  Makes a starting plan for someone who doesn't have one: meals for their day and
  diet, and a training week with exercises. The calorie and protein targets come
  from the phone's own maths (src/onboarding), never from the AI. The AI only
  fills those numbers with food and builds the week. The phone then checks the
  plan with the same rules as a plan someone brought.
  Uses the same GEMINI_API_KEY as the plan reader.
*/

/* A plan is worth a few more seconds, so the stronger model goes first here.
   Each try has its own time limit and the lighter model is the backup. */
const TRIES = [
  { model: 'gemini-flash-latest', level: ThinkingLevel.LOW, ms: 30000 },
  { model: 'gemini-flash-lite-latest', level: ThinkingLevel.LOW, ms: 22000 },
]
const ANCHORS = ['before-gym', 'after-gym', 'morning', 'midday', 'afternoon', 'evening', 'night', 'unknown']
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const DIETS: Record<string, string> = {
  veg: 'vegetarian (milk, curd and paneer are fine, no eggs, meat or fish)',
  egg: 'vegetarian plus eggs (no meat or fish)',
  nonveg: 'non-vegetarian (eggs, chicken and fish are fine; keep most meals simple home food)',
  vegan: 'vegan (no milk, curd, paneer, ghee, eggs, meat or fish)',
}
const GOALS: Record<string, string> = {
  lose: 'lose fat', recomp: 'lose fat and build muscle', muscle: 'build muscle', steady: 'stay fit', better: 'eat better',
}
const LEVELS: Record<string, string> = { new: 'new to training', back: 'has trained on and off', regular: 'has trained steadily for a year or more' }

const str = { type: Type.STRING }
const num = { type: Type.NUMBER }
const list = { type: Type.ARRAY, items: str }

const schema = {
  type: Type.OBJECT,
  properties: {
    meals: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: str, anchor: { type: Type.STRING, enum: ANCHORS }, time: str,
          items: list, calories: num, protein: num, options: list,
        },
        required: ['name', 'anchor', 'time', 'items', 'calories', 'protein'],
      },
    },
    rules: list,
    workout: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { day: { type: Type.STRING, enum: DAYS }, focus: str, rest: { type: Type.BOOLEAN }, exercises: list },
        required: ['day', 'rest'],
      },
    },
    summary: str,
  },
  required: ['meals', 'workout'],
}

/* Gemini refuses deadlines under 10 seconds (400 INVALID_ARGUMENT), so every try gets at least 15.
   A 400 (the request itself is wrong) or 402 (billing) won't change on the next model or the next
   try, so it is passed straight back and the phone doesn't try again. */
const statusOf = (e: unknown) => (e instanceof ApiError ? e.status : Number(/"code":\s*(\d{3})/.exec(String(e))?.[1]) || undefined)
const final = (code: number | undefined) => code === 400 || code === 402

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const texts = (v: unknown, max: number, each: number) =>
  Array.isArray(v) ? v.map(x => text(x, each)).filter((x): x is string => !!x).slice(0, max) : []
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const isHHMM = (v: unknown) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

interface Ask {
  calories: number; protein: number; diet: string; goal: string; sex: string; age: number; weight: number
  experience: string; days: number; place: 'gym' | 'home'; wake: number; sleep: number; workStart: number; workEnd: number; gymTime: number
  health: string[]; avoid?: string; again?: number
}

function prompt(q: Ask): string {
  const health = q.health.filter(h => h !== 'none')
  return `Make a simple, realistic starting plan for one person in India. Plain home food they can actually eat every day.

THE PERSON
- ${q.sex === 'female' ? 'Woman' : q.sex === 'male' ? 'Man' : 'Adult'}, ${q.age}, ${q.weight} kg. Goal: ${GOALS[q.goal] ?? 'stay fit'}.
- Eats ${DIETS[q.diet] ?? DIETS.veg}.
- Wakes ${hhmm(q.wake)}, works ${hhmm(q.workStart)} to ${hhmm(q.workEnd)}, trains around ${hhmm(q.gymTime)}, sleeps ${hhmm(q.sleep)}.
- ${LEVELS[q.experience] ?? LEVELS.new}. Trains ${q.days} days a week ${q.place === 'home' ? 'at home with no equipment beyond a mat' : 'at a gym'}.
${health.length ? `- Has told us about: ${health.join(', ')}. Keep food choices sensible for that. No medical claims.\n` : ''}${q.avoid ? `- Doesn't eat: ${q.avoid}.\n` : ''}
MEALS
- 3 to 5 meals. Their calories must add up to ${q.calories} a day (within 3 percent), and protein to about ${q.protein} g.
- Times fit their day: breakfast after waking, nothing heavy in work hours that needs cooking, a meal or snack near training (before it if training is early, after it otherwise), dinner at least 2 hours before sleep. Times as HH:MM, 24 hour.
- Name each meal plainly: Breakfast, Lunch, Snack, Dinner, Before gym, After gym.
- Every item has an amount in home measures: "2 rotis", "1 katori dal", "100 g paneer", "1 cup curd", "2 boiled eggs". Common Indian foods only, nothing they'd have to hunt for. No protein powder unless the protein can't be reached otherwise.
- calories and protein (grams) for each meal, honest numbers for the items written.
- options: one swap per meal with about the same calories, e.g. "Poha instead of upma".
- anchor: before-gym or after-gym for meals tied to training, otherwise morning, midday, afternoon, evening or night.

TRAINING
- All 7 days, mon to sun. Exactly ${q.days} training days, with rest days spread between them.
- focus: a short name like Push, Pull, Legs, Upper body, Lower body, Full body${q.place === 'home' ? ', Full body at home' : ''}. ${q.experience === 'new' ? 'They are new, so full body sessions suit best.' : ''}
- exercises: 4 to 6 per training day, each as "Name, sets × reps", e.g. "Bench press, 3 × 8-10". ${q.place === 'home' ? 'Bodyweight only.' : 'Gym machines and free weights.'} Leave empty on rest days.

RULES
- 3 to 5 short lines that matter most for this plan, e.g. "Chai without sugar, up to 2 cups". One line each, under 10 words.

summary: one short sentence, e.g. "A 1,850 calorie plan with 4 meals and 4 gym days".${q.again ? `\nThis is attempt ${q.again + 1}: pick different dishes from a usual first try.` : ''}`
}

function clean(out: Record<string, unknown>, q: Ask) {
  let meals = (Array.isArray(out.meals) ? out.meals : []).slice(0, 6).map((m: Record<string, unknown>) => ({
    name: text(m.name, 40) ?? 'Meal',
    anchor: ANCHORS.includes(m.anchor as string) ? (m.anchor as string) : 'unknown',
    time: isHHMM(m.time) ? (m.time as string) : undefined,
    items: texts(m.items, 10, 80),
    kcal: typeof m.calories === 'number' && m.calories > 0 ? m.calories : 0,
    protein: typeof m.protein === 'number' && m.protein > 0 ? m.protein : 0,
    options: texts(m.options, 3, 100),
  })).filter(m => m.items.length)
  if (meals.length < 2) return null
  // Hold the day to the phone's target, so a plan that's followed to the letter is a full day
  const sum = meals.reduce((s, m) => s + m.kcal, 0)
  if (sum > 0 && Math.abs(sum - q.calories) / q.calories > 0.03) meals = meals.map(m => ({ ...m, kcal: (m.kcal * q.calories) / sum }))
  const seen = new Set<string>()
  const workout = (Array.isArray(out.workout) ? out.workout : [])
    .filter((d: Record<string, unknown>) => DAYS.includes(d.day as string) && !seen.has(d.day as string) && seen.add(d.day as string))
    .map((d: Record<string, unknown>) => ({ day: d.day as string, focus: d.rest ? undefined : text(d.focus, 30), rest: !!d.rest, exercises: d.rest ? [] : texts(d.exercises, 8, 60) }))
  for (const d of DAYS) if (!seen.has(d)) workout.push({ day: d, focus: undefined, rest: true, exercises: [] })
  workout.sort((x, y) => DAYS.indexOf(x.day) - DAYS.indexOf(y.day))
  const r = (n: number) => Math.round(n)
  return {
    notAPlan: false,
    calories: q.calories,
    protein: r(meals.reduce((s, m) => s + m.protein, 0)),
    estimated: false,
    meals: meals.map(m => ({
      name: m.name, anchor: m.anchor, time: m.time, items: m.items,
      calories: [r(m.kcal), r(m.kcal)], protein: m.protein ? [r(m.protein), r(m.protein)] : undefined,
      estimated: false, soft: false, options: m.options,
    })),
    rules: texts(out.rules, 5, 80),
    workout,
    workoutDays: workout.filter(d => !d.rest).length,
    summary: text(out.summary, 120),
  }
}

export async function POST(request: Request): Promise<Response> {
  const key = process.env.GEMINI_API_KEY
  if (!key) return json({ error: 'not-set-up' }, 503)

  let q: Ask
  try { q = await request.json() } catch { return json({ error: 'bad-request' }, 400) }
  const n = (v: unknown, lo: number, hi: number) => typeof v === 'number' && v >= lo && v <= hi
  if (!n(q.calories, 1000, 5000) || !n(q.protein, 30, 300) || !n(q.days, 1, 7) || !n(q.wake, 0, 1439) || !n(q.sleep, 0, 1439)) return json({ error: 'bad-request' }, 400)
  q.health = Array.isArray(q.health) ? q.health.filter(h => typeof h === 'string').slice(0, 8) : []
  q.avoid = text(q.avoid, 120)

  const ai = new GoogleGenAI({ apiKey: key })
  const ask = (t: (typeof TRIES)[number], thinking: boolean) => ai.models.generateContent({
    model: t.model,
    contents: [{ role: 'user', parts: [{ text: prompt(q) }] }],
    config: {
      responseMimeType: 'application/json', responseSchema: schema, temperature: q.again ? 0.9 : 0.4,
      ...(thinking ? { thinkingConfig: { thinkingLevel: t.level } } : {}),
      httpOptions: { timeout: t.ms, retryOptions: { attempts: 1 } },
      abortSignal: AbortSignal.timeout(t.ms),
    },
  })
  let busy = false
  for (const t of TRIES) {
    const began = Date.now()
    try {
      let res
      try { res = await ask(t, true) }
      catch (e) {
        if (!/thinking/i.test(String(e))) throw e
        res = await ask(t, false)
      }
      const plan = clean(JSON.parse(res.text ?? '{}'), q)
      console.log(`[make-plan] ${t.model} ${plan ? 'ok' : 'thin'} ${Date.now() - began}ms`)
      if (plan) return json(plan)
    } catch (e) {
      const msg = String(e)
      console.error(`[make-plan] ${t.model} failed ${Date.now() - began}ms: ${msg.slice(0, 200)}`)
      const code = statusOf(e)
      if (final(code)) return json({ error: 'rejected' }, code)
      if (msg.includes('429') || msg.toLowerCase().includes('quota')) busy = true
    }
  }
  return json({ error: busy ? 'busy' : 'failed' }, busy ? 429 : 502)
}
