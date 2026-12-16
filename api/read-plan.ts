import { ApiError, GoogleGenAI, ThinkingLevel, Type } from '@google/genai'

/*
  Reads a diet or fitness plan from photos or a PDF. Pulls out each meal, the
  rules written on the plan and the workout week, plus the daily numbers.
  It only reads. Whether the plan suits the person is worked out on the phone
  with plain maths (src/onboarding/planCheck.ts), never by the AI.
  Runs on Vercel (free), so the Gemini key never reaches the phone.
  Needs GEMINI_API_KEY set in Vercel → Settings → Environment Variables.
*/

/* Each try has its own time limit, and the second model is the backup for any failure. */
const TRIES = [
  { model: 'gemini-flash-lite-latest', level: ThinkingLevel.LOW, ms: 25000 },
  { model: 'gemini-flash-latest', level: ThinkingLevel.LOW, ms: 28000 },
]
const MAX_BYTES = 4 * 1024 * 1024
const MAX_FILES = 3
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']
const ANCHORS = ['before-gym', 'after-gym', 'morning', 'midday', 'afternoon', 'evening', 'night', 'unknown']
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

const PROMPT = `You are reading a person's diet or fitness plan (from a dietitian, coach, gym or app).
There may be more than one image. Treat them as one plan. Copy what is written. Do not improve it.

DAILY TOTALS
- If the plan states daily calories or protein, copy them. A range like "1,705 to 1,805" goes into caloriesLow and caloriesHigh. A single number goes into both.
- If it only lists meals and portions, estimate from those meals (typical Indian portions if unclear) and set "estimated" to true.

MEALS, one entry per meal, in the order written
- name: as written, e.g. "Breakfast (Post-Gym)".
- anchor: when it is eaten. Use "before-gym" or "after-gym" if the plan ties the meal to the workout. Otherwise morning, midday, afternoon, evening or night. "unknown" if you cannot tell.
- time: only if the plan gives a clock time, as HH:MM in 24 hour form. Never invent one.
- items: each food with its amount, as written.
- caloriesLow, caloriesHigh, proteinLow, proteinHigh: the meal's own numbers if written. If the meal has an optional add-on, the low number is without it and the high number is with it. If the plan gives no number for the meal, estimate and set mealEstimated to true.
- soft: true when the portion depends on someone else's cooking, such as a canteen, mess, tiffin or restaurant.
- options: swaps or optional add-ons the plan allows for this meal.
- restDay: what changes for this meal on rest days, only if the plan says so.

Supplements or drinks with no calories (creatine, black coffee, BCAA in water) are not meals. Put them under rules.

RULES: every limit or instruction written on the plan that is not a meal, e.g. "7 eggs max", "zero sugary chai". One short line each, as written.

WORKOUT: one entry per day of the week the plan mentions. day is mon to sun. focus is what is trained, as written. rest is true for off days.
- workoutDays: training days per week, only if the plan says so or the workout week shows it.
- waterLitres: daily water, only if the plan says so.

If something isn't there, leave it out. Never guess workout days, water or clock times.
summary: one short, friendly sentence (max 15 words), e.g. "A 1,800 calorie plan with 5 meals and 5 gym days".
If this is not a diet or fitness plan at all, set notAPlan to true.`

const num = { type: Type.NUMBER }
const str = { type: Type.STRING }
const bool = { type: Type.BOOLEAN }
const list = { type: Type.ARRAY, items: str }

const schema = {
  type: Type.OBJECT,
  properties: {
    notAPlan: bool,
    caloriesLow: num, caloriesHigh: num, proteinLow: num, proteinHigh: num,
    estimated: bool,
    meals: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: str,
          anchor: { type: Type.STRING, enum: ANCHORS },
          time: str,
          items: list,
          caloriesLow: num, caloriesHigh: num, proteinLow: num, proteinHigh: num,
          mealEstimated: bool,
          soft: bool,
          options: list,
          restDay: str,
        },
        required: ['name', 'anchor'],
      },
    },
    rules: list,
    workout: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { day: { type: Type.STRING, enum: DAYS }, focus: str, rest: bool },
        required: ['day', 'rest'],
      },
    },
    workoutDays: num,
    waterLitres: num,
    summary: str,
  },
  required: ['notAPlan'],
}

/* Gemini refuses deadlines under 10 seconds (400 INVALID_ARGUMENT), so every try gets at least 15.
   A 400 (the request itself is wrong) or 402 (billing) won't change on the next model or the next
   try, so it is passed straight back and the phone doesn't try again. */
const statusOf = (e: unknown) => (e instanceof ApiError ? e.status : Number(/"code":\s*(\d{3})/.exec(String(e))?.[1]) || undefined)
const final = (code: number | undefined) => code === 400 || code === 402

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/* Keep only what makes sense. Anything out of range is dropped, not passed on. */
const inRange = (n: unknown, lo: number, hi: number) => (typeof n === 'number' && n >= lo && n <= hi ? Math.round(n) : undefined)
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const texts = (v: unknown, max: number, each: number) =>
  Array.isArray(v) ? v.map(x => text(x, each)).filter((x): x is string => !!x).slice(0, max) : []
/** Low and high in order. One number fills both. */
function span(lo: unknown, hi: unknown, min: number, max: number): [number, number] | undefined {
  const a = inRange(lo, min, max), b = inRange(hi, min, max)
  if (a === undefined && b === undefined) return undefined
  const x = a ?? b!, y = b ?? a!
  return [Math.min(x, y), Math.max(x, y)]
}

function clean(out: Record<string, unknown>) {
  const meals = (Array.isArray(out.meals) ? out.meals : []).slice(0, 10).map((m: Record<string, unknown>) => {
    const cal = span(m.caloriesLow, m.caloriesHigh, 0, 3000)
    const pro = span(m.proteinLow, m.proteinHigh, 0, 250)
    return {
      name: text(m.name, 60) ?? 'Meal',
      anchor: ANCHORS.includes(m.anchor as string) ? (m.anchor as string) : 'unknown',
      time: typeof m.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(m.time) ? m.time : undefined,
      items: texts(m.items, 12, 120),
      calories: cal, protein: pro,
      estimated: !!m.mealEstimated,
      soft: !!m.soft,
      options: texts(m.options, 6, 120),
      restDay: text(m.restDay, 120),
    }
  })
  const seen = new Set<string>()
  const workout = (Array.isArray(out.workout) ? out.workout : [])
    .filter((d: Record<string, unknown>) => DAYS.includes(d.day as string) && !seen.has(d.day as string) && seen.add(d.day as string))
    .map((d: Record<string, unknown>) => ({ day: d.day as string, focus: text(d.focus, 60), rest: !!d.rest }))
  const calories = span(out.caloriesLow, out.caloriesHigh, 800, 6000)
  const protein = span(out.proteinLow, out.proteinHigh, 20, 400)
  const mid = (s?: [number, number]) => (s ? Math.round((s[0] + s[1]) / 2) : undefined)
  const trained = workout.filter(d => !d.rest).length
  return {
    notAPlan: !!out.notAPlan,
    // The single numbers the setup screens already use: the middle of the plan's range
    calories: mid(calories),
    protein: mid(protein),
    caloriesRange: calories,
    proteinRange: protein,
    estimated: !!out.estimated,
    meals,
    rules: texts(out.rules, 12, 120),
    workout,
    workoutDays: inRange(out.workoutDays, 0, 7) ?? (workout.length === 7 ? trained : undefined),
    waterMl: typeof out.waterLitres === 'number' && out.waterLitres >= 0.5 && out.waterLitres <= 8 ? Math.round(out.waterLitres * 1000) : undefined,
    summary: text(out.summary, 120),
  }
}

export async function POST(request: Request): Promise<Response> {
  const key = process.env.GEMINI_API_KEY
  if (!key) return json({ error: 'not-set-up' }, 503)

  type FileIn = { data?: string; mimeType?: string }
  let body: FileIn & { files?: FileIn[] }
  try { body = await request.json() } catch { return json({ error: 'bad-request' }, 400) }
  // One plan can be several screenshots, e.g. the diet and the workout week
  const files = Array.isArray(body.files) ? body.files : [body]
  if (!files.length || files.length > MAX_FILES) return json({ error: 'unsupported' }, 400)
  for (const f of files) if (!f?.data || !f.mimeType || !ALLOWED.includes(f.mimeType)) return json({ error: 'unsupported' }, 400)
  if (files.reduce((n, f) => n + f.data!.length * 0.75, 0) > MAX_BYTES) return json({ error: 'too-big' }, 413)
  const parts = [...files.map(f => ({ inlineData: { mimeType: f.mimeType!, data: f.data! } })), { text: PROMPT }]

  const ai = new GoogleGenAI({ apiKey: key })
  const ask = (t: (typeof TRIES)[number], thinking: boolean) => ai.models.generateContent({
    model: t.model,
    contents: [{ role: 'user', parts }],
    config: {
      responseMimeType: 'application/json', responseSchema: schema, temperature: 0,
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
      const out = clean(JSON.parse(res.text ?? '{}'))
      console.log(`[read-plan] ${t.model} ok ${Date.now() - began}ms`)
      return json(out)
    } catch (e) {
      const msg = String(e)
      console.error(`[read-plan] ${t.model} failed ${Date.now() - began}ms: ${msg.slice(0, 200)}`)
      const code = statusOf(e)
      if (final(code)) return json({ error: 'rejected' }, code)
      if (msg.includes('429') || msg.toLowerCase().includes('quota')) busy = true
    }
  }
  return json({ error: busy ? 'busy' : 'failed' }, busy ? 429 : 502)
}
