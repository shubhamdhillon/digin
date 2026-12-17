/* How a day is judged: the margin, the plan line, eating too little, rest days, today's mark, the titles and the today line. */
import { describe, expect, test } from 'vitest'
import { defaultAnswers, type Answers } from '../onboarding/answers'
import type { PlanMeal } from '../lib/readPlan'
import { coachOf } from './plan'
import { plannedRows } from './meal'
import { costTitle, dayLine, dayTitle, dayWords, evalDay, markOf, todayLine, type Ctx } from './score'
import type { DayLog, Extra, Journal } from './log'

/* A test plan: four meals, 2,000 a day; the gym on Monday and Thursday */
const meal = (name: string, time: string, kcal: number): PlanMeal =>
  ({ name, anchor: 'unknown', time, items: [`${name} as planned`], calories: [kcal, kcal], estimated: false, soft: false, options: [] })
const answers = (kcals = [500, 600, 200, 700]): Answers => ({
  ...defaultAnswers,
  planDetail: {
    meals: [meal('Breakfast', '08:00', kcals[0]), meal('Lunch', '13:00', kcals[1]), meal('Snack', '17:00', kcals[2]), meal('Dinner', '20:00', kcals[3])],
    rules: [],
    workout: [{ day: 'mon', focus: 'Push', rest: false }, { day: 'thu', focus: 'Pull', rest: false }],
  },
})
// The day's numbers, set here so the tests don't depend on the plan maths: target 2,000, so the margin is 200
const COACH = { target: 2000, unit: 500, workoutKcal: 250, walkPerMin: 4 }

const TODAY = '2026-12-17'      // a Thursday: the gym
const REST = '2026-12-15'       // a Tuesday: rest day
const GYM = '2026-12-14'        // a Monday: the gym

function ctxOf(days: Record<string, DayLog>, a = answers(), now = 14 * 60): Ctx {
  const j: Journal = { start: '2026-12-01', joined: '2026-12-01', days }
  return { a, coach: { ...coachOf(a), ...COACH }, j, today: TODAY, now }
}
const MEALS = ['m0', 'm1', 'm2', 'm3']
/** A day with these meals eaten as planned (or skipped), extras on top, and the workout's answer */
function day(o: { ate?: string[]; skipped?: string[]; extras?: Extra[]; workout?: 'done' | 'skip' }, a = answers()): DayLog {
  const kcals = (a.planDetail!.meals.map(m => m.calories![0]))
  const meals: DayLog['meals'] = {}
  for (const id of o.ate ?? []) {
    const i = MEALS.indexOf(id)
    meals[id] = { status: 'done', at: 600, planKcal: kcals[i], rows: plannedRows({ items: a.planDetail!.meals[i].items }) }
  }
  for (const id of o.skipped ?? []) meals[id] = { status: 'skip', at: 600 }
  return { meals, water: 0, extras: o.extras ?? [], walks: [], ...(o.workout ? { workout: { status: o.workout } } : {}) }
}
const extra = (kcal: number, more: Partial<Extra> = {}): Extra => ({ cat: 'other', text: 'extra', kcal, at: 900, id: `x${kcal}`, ...more })

describe('the margin', () => {
  // A rest day: all four meals as planned (2,000), plus an extra
  const on = (more: number) => evalDay(ctxOf({ [REST]: day({ ate: MEALS, extras: [extra(more)] }) }), REST)

  test('just under the margin is a full day, and costs nothing', () => {
    const e = on(190)
    expect(e.settled).toBe('full')
    expect(e.over).toBe(0)
    expect(e.lost).toBe(0)
    expect(dayTitle(e)).toBe('A full day')
  })

  test('just over: only the part past the margin counts', () => {
    const e = on(260)
    expect(e.over).toBe(60)
    expect(e.settled).toBe('part')
    expect(e.lost).toBeCloseTo(0.12)
    expect(dayTitle(e)).toBe('Cost a little')
  })

  test('well over is off plan, and the finish date moves by the same amount', () => {
    const e = on(800)
    expect(e.over).toBe(600)
    expect(e.settled).toBe('off')
    expect(e.lost).toBeCloseTo(1.2)
    expect(dayTitle(e)).toBe('Cost you a day')
  })

  test('a full day under the 0.1 band never moves the finish date', () => {
    const e = on(240)   // 40 over: a cost of 0.08
    expect(e.settled).toBe('full')
    expect(e.cost).toBeCloseTo(0.08)
    expect(e.lost).toBe(0)
  })
})

describe('the plan line', () => {
  test('a plan whose meals add up to more than the target: eating exactly the plan is a full day', () => {
    const a = answers([700, 800, 200, 700])   // 2,400
    const e = evalDay(ctxOf({ [REST]: day({ ate: MEALS }, a) }, a), REST)
    expect(e.eaten).toBe(2400)
    expect(e.settled).toBe('full')
    expect(e.lost).toBe(0)
  })

  test('the margin is 10% of the target, on top of the larger plan', () => {
    const a = answers([700, 800, 200, 700])   // 2,400 + 200
    const just = evalDay(ctxOf({ [REST]: day({ ate: MEALS, extras: [extra(200)] }, a) }, a), REST)
    expect(just.over).toBe(0)
    const past = evalDay(ctxOf({ [REST]: day({ ate: MEALS, extras: [extra(300)] }, a) }, a), REST)
    expect(past.over).toBe(100)
  })
})

describe('eating too little', () => {
  test('is still a full day, with its own line, and the mark and the date agree', () => {
    const e = evalDay(ctxOf({ [REST]: day({ ate: ['m0'], skipped: ['m1', 'm2', 'm3'] }) }), REST)
    expect(e.tooLittle).toBe(true)
    expect(e.settled).toBe('full')
    expect(e.lost).toBe(0)
    expect(dayLine(ctxOf({}), e)).toBe("You ate well under plan. That doesn't speed things up.")
  })
})

describe('rest days', () => {
  test('a rest day that went to plan: the Zzz on solid', () => {
    const e = evalDay(ctxOf({ [REST]: day({ ate: MEALS }) }), REST)
    expect(e.rest).toBe(true)
    expect(markOf(e)).toBe('full')
  })

  test('a rest day that went over gets the wave or the lightning, like any day', () => {
    const part = evalDay(ctxOf({ [REST]: day({ ate: MEALS, extras: [extra(400)] }) }), REST)
    expect(markOf(part)).toBe('part')
    expect(dayWords(part)).toBe('part of a day')
    const off = evalDay(ctxOf({ [REST]: day({ ate: MEALS, extras: [extra(800)] }) }), REST)
    expect(markOf(off)).toBe('off')
    expect(dayWords(off)).toBe('off plan')
  })

  test('a skipped gym day counts against it, as before', () => {
    const e = evalDay(ctxOf({ [GYM]: day({ ate: MEALS, workout: 'skip' }) }), GYM)
    expect(e.missed).toBe(250)
    expect(e.settled).toBe('part')
    expect(dayTitle(e)).toBe('Cost half a day')
  })
})

describe("today's mark", () => {
  test('waits while anything is still being read, then shows', () => {
    const reading = extra(0, { kcal: undefined, pending: { id: 'r1', since: Date.now() } })
    const busy = evalDay(ctxOf({ [TODAY]: day({ ate: MEALS, extras: [reading], workout: 'done' }) }), TODAY)
    expect(busy.complete).toBe(true)
    expect(busy.calculating).toBe(1)
    expect(markOf(busy)).toBe('open')
    expect(dayWords(busy)).toBe('today')
    const done = evalDay(ctxOf({ [TODAY]: day({ ate: MEALS, extras: [extra(100)], workout: 'done' }) }), TODAY)
    expect(markOf(done)).toBe('full')
    expect(dayWords(done)).toBe('today, a full day')
  })

  test('no mark while meals are still to come', () => {
    const e = evalDay(ctxOf({ [TODAY]: day({ ate: ['m0'] }) }), TODAY)
    expect(markOf(e)).toBe('open')
  })

  test('food that needs calories counts as nothing; the mark comes from what is known', () => {
    const stuck = extra(0, { kcal: undefined, pending: { id: 'r2', since: 0, stuck: true, failed: true } })
    const e = evalDay(ctxOf({ [REST]: day({ ate: MEALS, extras: [stuck] }) }), REST)
    expect(e.needs).toBe(1)
    expect(e.settled).toBe('full')
    expect(e.tooLittle).toBe(false)
  })
})

describe('titles', () => {
  test('every title speaks of cost', () => {
    expect(costTitle(0)).toBe('A full day')
    expect(costTitle(0.09)).toBe('A full day')
    expect(costTitle(0.2)).toBe('Cost a little')
    expect(costTitle(0.5)).toBe('Cost half a day')
    expect(costTitle(1)).toBe('Cost you a day')
    expect(costTitle(2.4)).toBe('Cost you 2 days')
  })
})

describe('the today line', () => {
  const line = (d: DayLog) => todayLine(ctxOf({ [TODAY]: d }))

  test('on plan so far, with what is left', () => {
    expect(line(day({ ate: ['m0', 'm1'] }))).toBe('On plan so far. Snack, dinner and the gym left.')
    expect(line(day({ ate: ['m0', 'm1', 'm2'], workout: 'done' }))).toBe('On plan so far. Dinner left.')
  })

  test('a little over, inside the margin', () => {
    expect(line(day({ ate: ['m0', 'm1'], extras: [extra(150)] }))).toBe('A little over. Still a full day.')
  })

  test('over: what keeps it from costing more', () => {
    expect(line(day({ ate: ['m0', 'm1'], extras: [extra(600)] }))).toBe('Over today. Keep snack and dinner on plan.')
    expect(line(day({ ate: ['m0'], extras: [extra(600)] }))).toBe('Over today. Keep the rest on plan.')
    expect(line(day({ ate: MEALS, extras: [extra(600)] }))).toBe('Over today. The gym still helps.')
  })

  test('the gym skipped, the food on plan', () => {
    expect(line(day({ ate: ['m0', 'm1'], workout: 'skip' }))).toBe('The gym was skipped. Keep snack and dinner on plan.')
  })

  test("everything's in", () => {
    expect(line(day({ ate: MEALS, workout: 'done' }))).toBe("Everything's in.")
    expect(line(day({ ate: ['m0', 'm1'], skipped: ['m2', 'm3'], workout: 'done' }))).toBe("Everything's in.")
  })

  test('still calculating: no verdict yet', () => {
    const reading = extra(0, { kcal: undefined, pending: { id: 'r3', since: Date.now() } })
    expect(line(day({ ate: ['m0'], extras: [reading] }))).toBe('Calculating calories.')
  })
})
