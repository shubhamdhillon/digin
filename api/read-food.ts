import { ApiError, GoogleGenAI, ThinkingLevel, Type } from '@google/genai'

/*
  Reads what someone ate, typed or spoken, and estimates it item by item.
  It only estimates. Whether that makes a good or bad day is worked out on the
  phone with the same maths as everything else (src/today/score.ts), never by the AI.
  Runs on Vercel (free), so the Gemini key never reaches the phone.
  Uses the same GEMINI_API_KEY as the plan reader.
*/

/* Fastest first. Flash-Lite answers in a second or two and has the big free allowance;
   Flash is the backup when Lite is slow, busy or down. Each try has its own time limit,
   so one slow model can never hold the phone waiting. */
const TRIES = [
  { model: 'gemini-flash-lite-latest', level: ThinkingLevel.MINIMAL, ms: 15000 },
  { model: 'gemini-flash-latest', level: ThinkingLevel.LOW, ms: 15000 },
]
const MAX_AUDIO = 3 * 1024 * 1024
const AUDIO = ['audio/wav', 'audio/mp3', 'audio/mpeg', 'audio/aac', 'audio/ogg', 'audio/flac', 'audio/webm', 'audio/mp4']
const CATS = ['home', 'fruit', 'pizza', 'burger', 'fried', 'sweets', 'packaged', 'drinks', 'takeaway', 'other']

const PROMPT = `Someone in India is telling you what they ate or drank, typed or spoken. They may mix Hindi and English, like "do roti aur dal" or "ek plate momos".
Estimate it honestly, item by item.

ITEMS
- Split it into what was eaten, each with its amount, e.g. "2 aloo parathas", "1 katori dal", "1 cup chai".
- No amount given: assume one normal serving as eaten in an Indian home. If it sounds like a restaurant, takeaway, a street stall or a brand, use that place's usual portion.
- Count what usually goes into it: oil, ghee, butter, cream, the sugar in chai. Don't leave these out to make the number look better, and don't pad it either. Give the most likely number.
- Rough guides: roti 100, plain paratha 180, aloo paratha 280 with oil, katori dal 150, katori sabzi 150, cup of cooked rice 200, 2 idlis 130, plain dosa 170, masala dosa 350, samosa 260, plate of momos (8) 350, slice of medium pizza 250, chai with milk and sugar 90, 300 ml cold drink 130, 330 ml beer 150, glass of sweet lassi 250, gulab jamun 150 each.
- kcal and protein (grams) for each item.

ALSO
- name: what it was in 1 to 3 plain words, first letter capital only, e.g. "Aloo parathas", "Chai and biscuits", "Chicken biryani".
- cat: the closest group. home = a home-style meal (roti, dal, sabzi, rice, eggs, curd, poha). fruit = fruit, salad, nuts, sprouts. Then pizza, burger, fried, sweets, packaged, drinks, takeaway, other.
- heard: what they said, written clearly in the words they used, fixing obvious speech-to-text slips. For typed text, repeat it tidied up.
- lighter: one short line under 12 words with a lighter way to have the same thing right now, using what is in front of them, e.g. "Have one paratha with curd instead of two." Leave it empty if it is already light. No lecture, no "you should", no health claims.
- If it is not food or drink, or you cannot tell what was eaten, set notFood to true.`

const str = { type: Type.STRING }
const num = { type: Type.NUMBER }

const schema = {
  type: Type.OBJECT,
  properties: {
    notFood: { type: Type.BOOLEAN },
    heard: str,
    name: str,
    cat: { type: Type.STRING, enum: CATS },
    items: {
      type: Type.ARRAY,
      items: { type: Type.OBJECT, properties: { name: str, kcal: num, protein: num }, required: ['name', 'kcal'] },
    },
    lighter: str,
  },
  required: ['notFood'],
}

/* Gemini refuses deadlines under 10 seconds (400 INVALID_ARGUMENT), so every try gets at least 15.
   A 400 (the request itself is wrong) or 402 (billing) won't change on the next model or the next
   try, so it is passed straight back and the phone doesn't try again. */
const statusOf = (e: unknown) => (e instanceof ApiError ? e.status : Number(/"code":\s*(\d{3})/.exec(String(e))?.[1]) || undefined)
const final = (code: number | undefined) => code === 400 || code === 402

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const clamp = (n: unknown, lo: number, hi: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : 0)

function clean(out: Record<string, unknown>) {
  const items = (Array.isArray(out.items) ? out.items : []).slice(0, 12)
    .map((i: Record<string, unknown>) => ({ name: text(i.name, 80) ?? '', kcal: Math.round(clamp(i.kcal, 0, 3000)), protein: Math.round(clamp(i.protein, 0, 200)) }))
    .filter(i => i.name)
  const kcal = items.reduce((s, i) => s + i.kcal, 0)
  const name = text(out.name, 40)
  return {
    notFood: !!out.notFood || !items.length || !name,
    heard: text(out.heard, 300),
    name: name ? name.charAt(0).toUpperCase() + name.slice(1) : undefined,
    cat: CATS.includes(out.cat as string) ? out.cat : 'other',
    items,
    kcal: Math.min(kcal, 6000),
    protein: items.reduce((s, i) => s + i.protein, 0),
    lighter: text(out.lighter, 120),
  }
}

export async function POST(request: Request): Promise<Response> {
  const key = process.env.GEMINI_API_KEY
  if (!key) return json({ error: 'not-set-up' }, 503)

  let body: { text?: string; audio?: { data?: string; mimeType?: string } }
  try { body = await request.json() } catch { return json({ error: 'bad-request' }, 400) }

  const typed = text(body.text, 500)
  const audio = body.audio
  const parts: ({ text: string } | { inlineData: { mimeType: string; data: string } })[] = []
  if (typed) parts.push({ text: `What they wrote: ${typed}` })
  else if (audio?.data && audio.mimeType && AUDIO.includes(audio.mimeType)) {
    if (audio.data.length * 0.75 > MAX_AUDIO) return json({ error: 'too-long' }, 413)
    parts.push({ inlineData: { mimeType: audio.mimeType, data: audio.data } }, { text: 'The recording is them saying what they ate.' })
  } else return json({ error: 'bad-request' }, 400)
  parts.push({ text: PROMPT })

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
        // A model that doesn't take this thinking setting says so straight away: ask again without it
        if (!/thinking/i.test(String(e))) throw e
        res = await ask(t, false)
      }
      const out = clean(JSON.parse(res.text ?? '{}'))
      console.log(`[read-food] ${t.model} ok ${Date.now() - began}ms ${typed ? 'text' : 'voice'} notFood=${out.notFood} name=${out.name ? 'given' : 'missing'}`)
      return json(out)
    } catch (e) {
      const msg = String(e)
      console.error(`[read-food] ${t.model} failed ${Date.now() - began}ms: ${msg.slice(0, 200)}`)
      const code = statusOf(e)
      if (final(code)) return json({ error: 'rejected' }, code)
      if (msg.includes('429') || msg.toLowerCase().includes('quota')) busy = true
      // Whatever went wrong (slow, busy, down, not on this key), the next model gets a go
    }
  }
  return json({ error: busy ? 'busy' : 'failed' }, busy ? 429 : 502)
}
