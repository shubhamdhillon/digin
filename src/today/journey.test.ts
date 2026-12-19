/* Journey: How it's going for each goal, How far, kept days, and the header's date. The body judges, the logs explain. */
import { describe, expect, test } from 'vitest'
import { defaultAnswers, type Answers } from '../onboarding/answers'
import type { PlanMeal } from '../lib/readPlan'
import { coachOf } from './plan'
import { plannedRows } from './meal'
import { addDays, type DayLog, type Journal } from './log'
import { evalDay, header, type Ctx } from './score'
import { withWeight, trendOf, weightVerdict } from './weight'
import { tapePart, withPart } from './tape'
import { closedDays, filledIn, goingLabel, howFar, newestWeight, howItsGoing, keptDay, plannedGain } from './journey'

const START = '2026-11-02'   // a Monday: week 1
const week = (n: number, day = 0) => addDays(START, (n - 1) * 7 + day)

/* A plan of four meals, 2,000 a day, no gym days */
const meal = (name: string, time: string, kcal: number): PlanMeal =>
  ({ name, anchor: 'unknown', time, items: [`${name} as planned`], calories: [kcal, kcal], estimated: false, soft: false, options: [] })
const PLAN = {
  meals: [meal('Breakfast', '08:00', 500), meal('Lunch', '13:00', 600), meal('Snack', '17:00', 200), meal('Dinner', '20:00', 700)],
  rules: [], workout: [],
}
const who = (goal: Answers['goal'], more: Partial<Answers> = {}): Answers =>
  ({ ...defaultAnswers, goal, weight: 90, waistUnit: 'cm', weighIn: 'mon', planDetail: PLAN, ...more })
const base = (): Journal => ({ start: START, joined: START, days: {} })
const ctxOf = (a: Answers, j: Journal, today: string, now = 14 * 60): Ctx =>
  ({ a, coach: { ...coachOf(a), target: 2000, unit: 500, workoutKcal: 250, walkPerMin: 4, plannedFinish: a.byDate }, j, today, now })

const MEALS = ['m0', 'm1', 'm2', 'm3']
const KCAL = [500, 600, 200, 700]
/** A day with these meals eaten as planned, the rest skipped or left unanswered */
function day(ate: string[], skipped: string[] = []): DayLog {
  const meals: DayLog['meals'] = {}
  for (const id of ate) {
    const i = MEALS.indexOf(id)
    meals[id] = { status: 'done', at: 600, planKcal: KCAL[i], rows: plannedRows({ items: PLAN.meals[i].items }) }
  }
  for (const id of skipped) meals[id] = { status: 'skip', at: 600 }
  return { meals, water: 0, extras: [], walks: [] }
}
/** Days from..to (not including to) filled with a log */
const fill = (j: Journal, from: string, to: string, log: () => DayLog): Journal => {
  const days = { ...j.days }
  for (let k = from; k < to; k = addDays(k, 1)) days[k] = log()
  return { ...j, days }
}
/** Weights on the Mondays of weeks 1, 2, 3… */
const weekly = (kgs: number[], j = base()) => kgs.reduce((acc, kg, i) => withWeight(acc, week(i + 1), kg), j)

describe('days', () => {
  test("an unanswered meal is neither kept nor slipped: a full mark resting on it isn't a kept day", () => {
    const a = who('steady')
    const j = { ...base(), days: { [week(1, 1)]: day(MEALS), [week(1, 2)]: day(['m0', 'm1', 'm2']) } }
    const c = ctxOf(a, j, week(1, 3))
    const [d1, d2] = [evalDay(c, week(1, 1)), evalDay(c, week(1, 2))]
    expect(d2.state).toBe('full')
    expect(keptDay(d1)).toBe(true)
    expect(keptDay(d2)).toBe(false)
    expect(closedDays(c).filter(filledIn)).toHaveLength(2)
  })
})

describe('losing fat', () => {
  const lose = (more: Partial<Answers> = {}) => who('lose', { target: 80, startKg: 90, dateMode: 'pick', byDate: week(30), ...more })

  test('a verdict from the scale: no check date in the label', () => {
    expect(goingLabel(howItsGoing(ctxOf(lose(), weekly([90, 89.5]), week(3))))).toBe("How it's going")
  })
  test('weeks 1 to 3, or under 3 weekly weights: too early', () => {
    expect(howItsGoing(ctxOf(lose(), weekly([90, 89.5]), week(3)))).toMatchObject({ title: 'Too early to tell', line: 'First real check is week 4.', dot: null })
    expect(howItsGoing(ctxOf(lose(), weekly([90, 89.5]), week(5))).title).toBe('Too early to tell')
  })
  test("no weigh-in for over 14 days: can't tell", () => {
    expect(howItsGoing(ctxOf(lose(), weekly([90, 89.5, 89, 88.5]), week(7)))).toMatchObject({ title: "Can't tell yet", line: 'No weigh-in for 21 days.' })
  })
  test('at or below the goal: you did it, from the start to the weigh-in that reached it', () => {
    const v = howItsGoing(ctxOf(lose({ target: 89 }), weekly([90, 89.6, 89, 88.6]), week(5)))
    expect(v.title).toBe('You did it')
    expect(v.line).toMatch(/^1\.\d kg off\. 2 November to 16 November\.$/)
    expect(v.dot).toBeNull()
  })
  test('faster than 1% of the trend a week: too fast, before past the date', () => {
    const v = howItsGoing(ctxOf(lose({ byDate: week(3) }), weekly([90, 88.5, 87, 85.5]), week(5)))
    expect(v).toMatchObject({ title: 'Too fast', line: '1.5 kg a week. Faster than this and muscle goes with it.', dot: 'late' })
  })
  test('past the planned date and not reached', () => {
    const v = howItsGoing(ctxOf(lose({ byDate: week(5), dateMode: 'fixed' }), weekly([90, 89.6, 89.2, 88.8]), week(6)))
    expect(v.title).toBe('Past the date')
    expect(v.line).toMatch(/^1\.2 of 10 kg by 30 November\. At this pace, \d+ \w+( \d{4})?\.$/)
  })
  test('flat: off track; clean logs make it say something is not written down', () => {
    const j = weekly([90, 90, 90.1, 90, 90])
    expect(howItsGoing(ctxOf(lose(), j, week(5, 3)))).toMatchObject({ title: 'Off track', line: "The scale hasn't moved in 3 weeks." })
    const clean = fill(j, week(2), week(5, 3), () => day(MEALS))
    expect(howItsGoing(ctxOf(lose(), clean, week(5, 3))).line).toBe("Your days look clean, but the scale hasn't moved. Something isn't getting written down.")
  })
  test('against the planned finish: ahead, on track, drifting, off track', () => {
    const j = weekly([90, 89.5, 89, 88.5])
    const today = week(5)
    const finish = (weightVerdict(lose(), trendOf(j), 5) as { finish: string }).finish
    const at = (offset: number) => howItsGoing(ctxOf(lose({ byDate: addDays(finish, offset) }), j, today))
    expect(at(10)).toMatchObject({ title: 'Ahead', dot: 'on' })
    expect(at(10).line).toMatch(/^(Early|Mid|Late) \w+ looks early\. Planned (early|mid|late) \w+\.$/)
    expect(at(0)).toMatchObject({ title: 'On track', line: 'Down 1.5 kg in 5 weeks.', dot: 'on' })
    expect(at(-14)).toMatchObject({ title: 'Drifting', dot: 'late' })
    expect(at(-14).line).toMatch(/^(Early|Mid|Late) \w+ has become (early|mid|late) \w+\.$/)
    expect(at(-40).title).toBe('Off track')
    expect(at(-40).line).toMatch(/at this pace\. Planned/)
  })
  test('no goal weight: judged like Stay fit', () => {
    expect(howItsGoing(ctxOf(lose({ target: undefined }), base(), week(2))).line).toBe('Two full weeks first.')
  })
  test('eating too little on 8 of the last 14 days turns on track into look closer', () => {
    const j = weekly([90, 89.5, 89, 88.5])
    const today = week(5)
    const finish = (weightVerdict(lose(), trendOf(j), 5) as { finish: string }).finish
    const low = fill(j, addDays(today, -14), addDays(today, -6), () => day(['m0', 'm1'], ['m2', 'm3']))
    const ok = fill(low, addDays(today, -6), today, () => day(MEALS))
    expect(howItsGoing(ctxOf(lose({ byDate: finish }), ok, today))).toMatchObject({
      title: 'Look closer', line: 'Under your plan 8 of the last 14 days. Eat the plan, all of it.', dot: 'late',
    })
  })
})

describe('losing fat and building muscle', () => {
  const recomp = (more: Partial<Answers> = {}) => who('recomp', { startKg: 90, dateMode: 'pick', byDate: week(13), ...more })
  /** The start check's waist on week 1's Tuesday, then waists at weeks 4, 8 */
  const tape = (j: Journal, waists: [number, number, boolean?][], lifts?: [number, number][]) => {
    let out = withPart(j, 'start', 'waist', tapePart([88, 88], week(1, 1)))
    if (lifts) out = withPart(out, 'start', 'lifts', { sets: [{ name: 'Squat', kg: 80, reps: 6 }, { name: 'Rows', kg: 40, reps: 10 }], day: week(1, 1) })
    for (const [w, cm, late] of waists) out = withPart(out, week(w), 'waist', tapePart([cm, cm], week(w), !!late))
    if (lifts) for (const [w, kg] of lifts) out = withPart(out, week(w), 'lifts', { sets: [{ name: 'Squat', kg, reps: 6 }, { name: 'Rows', kg: 40, reps: 10 }], day: week(w) })
    return out
  }
  const held = weekly([90, 90.2, 89.8, 90, 90.1, 89.9, 90, 90.2])

  test("no tape: can't judge", () => {
    expect(howItsGoing(ctxOf(recomp({ waistKnown: false }), base(), week(9))).title).toBe("Can't judge yet")
  })
  test('no start waist; only the start check; a check due without its waist', () => {
    expect(howItsGoing(ctxOf(recomp(), base(), week(2))).line).toBe('Your start check comes first.')
    expect(howItsGoing(ctxOf(recomp(), tape(base(), []), week(3))).line).toBe('First tape check is week 4.')
    expect(howItsGoing(ctxOf(recomp(), tape(base(), []), week(4, 2)))).toMatchObject({ title: "Can't tell yet", line: 'The week 4 tape check is due.' })
  })
  test('week 4 can only give an early sign; week 8 gives the full verdict', () => {
    const v4 = howItsGoing(ctxOf(recomp(), tape(held, [[4, 86]]), week(5)))
    expect(v4).toMatchObject({ title: 'Early sign', line: 'Waist 2 cm down. Week 8 confirms.', dot: 'on' })
    expect(goingLabel(v4)).toBe("How it's going · 23 Nov check")
    const v8 = howItsGoing(ctxOf(recomp(), tape(held, [[4, 86], [8, 86]]), week(9)))
    expect(v8).toMatchObject({ title: 'On track', line: 'Waist 2 cm down. Weight held. This is what it should look like.' })
  })
  test('an evening reading widens the limit to 3 cm', () => {
    expect(howItsGoing(ctxOf(recomp(), tape(held, [[8, 85.5, true]]), week(9))).title).toBe('Drifting')
    expect(howItsGoing(ctxOf(recomp(), tape(held, [[8, 85, true]]), week(9))).title).toBe('On track')
  })
  test('the table', () => {
    const at = (j: Journal) => howItsGoing(ctxOf(recomp(), j, week(9)))
    const down = weekly([90, 89.5, 89, 88.5, 88, 87.5, 87, 86.5])
    const up = weekly([90, 90.3, 90.6, 90.9, 91.2, 91.5, 91.8, 92.1])
    expect(at(tape(down, [[8, 86]])).line).toMatch(/^Waist 2 cm down and weight \d\.\d kg down\. More than fat is going\. Eat the plan\./)
    expect(at(tape(base(), [[8, 86]], [[8, 75]])).line).toMatch(/^Waist 2 cm down, but lifts are down too\. Eat the plan, all of it\./)
    expect(at(tape(up, [[8, 86]])).line).toMatch(/^Waist 2 cm down\./)
    expect(at(tape(base(), [[8, 86]])).title).toBe('On track')
    expect(at(tape(up, [[8, 88]], [[8, 85]]))).toMatchObject({ title: 'Could be muscle', dot: null })
    expect(at(tape(up, [[8, 88]], [[8, 85]])).line).toMatch(/^Weight up 2\.\d kg, waist the same, lifts up\. Week 12 will say\./)
    expect(at(tape(down, [[8, 88]])).line).toMatch(/^Weight \d\.\d kg down, waist the same\. That isn't fat going\./)
    expect(at(tape(held, [[8, 88]])).line).toBe('Waist about the same at week 8.')
    expect(at(tape(up, [[8, 88]], [[8, 80]])).title).toBe('Drifting')
    expect(at(tape(held, [[8, 90]]))).toMatchObject({ title: 'Off track', line: 'Waist 2 cm up since 3 November.' })
  })
  test('since the check: half or fewer days kept adds a second line', () => {
    let j = tape(held, [[8, 86]])
    j = fill(j, week(8, 1), week(9, 2), () => day(['m0', 'm1', 'm2']))
    const v = howItsGoing(ctxOf(recomp(), j, week(9, 2)))
    expect(v.line2).toBe('Since then: 0 of 8 days kept.')
  })
})

describe('building muscle', () => {
  const muscle = (more: Partial<Answers> = {}) => who('muscle', { weight: 70, startKg: 70, pace: 'steady', dateMode: 'pick', byDate: week(13), ...more })
  test('too early, then on track, too early, drifting, off track', () => {
    expect(howItsGoing(ctxOf(muscle(), weekly([70, 70.3]), week(3))).title).toBe('Too early to tell')
    expect(howItsGoing(ctxOf(muscle(), weekly([70, 70.3, 70.6, 70.9, 71.2]), week(5)))).toMatchObject({ title: 'On track', dot: 'on' })
    expect(howItsGoing(ctxOf(muscle(), weekly([70, 70, 70.1, 70.2, 70.2]), week(5))).title).toBe('Too early to tell')
    expect(howItsGoing(ctxOf(muscle(), weekly([70, 70, 70.1, 70.2, 70.2, 70.3, 70.3, 70.4, 70.4]), week(9))).line)
      .toMatch(/^Up 0\.\d kg in 9 weeks\. The plan expected 2\.\d kg\.$/)
    expect(howItsGoing(ctxOf(muscle(), weekly([70, 69.8, 69.6, 69.4, 69.2]), week(5)))).toMatchObject({ title: 'Off track' })
  })
  test('the waist up at a check wins over the rest', () => {
    let j = weekly([70, 70.3, 70.6, 70.9, 71.2])
    j = withPart(j, 'start', 'waist', tapePart([80, 80], week(1, 1)))
    j = withPart(j, week(4), 'waist', tapePart([83, 83], week(4)))
    expect(howItsGoing(ctxOf(muscle(), j, week(5))).line).toMatch(/^Waist 3 cm up\. Gaining faster than muscle can\./)
  })
  test('the planned gain: start × rate × weeks', () => {
    expect(plannedGain(muscle(), 70, 4)).toBeCloseTo(1.4)
    expect(plannedGain(muscle({ pace: 'easy' }), 70, 4)).toBeCloseTo(0.7)
    expect(plannedGain(muscle({ pace: undefined }), 70, 4)).toBeCloseTo(1.4)
  })
})

describe('stay fit and eat better: weeks kept', () => {
  const steady = who('steady')
  test('two full weeks first', () => {
    expect(howItsGoing(ctxOf(steady, base(), week(2, 3))).title).toBe('Too early to tell')
  })
  test('holding, slipping, and too many blank days', () => {
    const kept = fill(base(), week(1), week(4), () => day(MEALS))
    expect(howItsGoing(ctxOf(steady, kept, week(4)))).toMatchObject({ title: 'Holding', line: '3 of 3 weeks kept.', dot: 'on' })
    const off = fill(base(), week(1), week(4), () => ({ ...day(MEALS), extras: [{ cat: 'sweets', text: 'cake', kcal: 1200, at: 1200, id: 'x' }] }))
    expect(howItsGoing(ctxOf(steady, off, week(4)))).toMatchObject({ title: 'Slipping', line: '0 of 3 weeks kept.' })
    const blank = fill(base(), week(1), week(1, 5), () => day(MEALS))
    expect(howItsGoing(ctxOf(steady, blank, week(4))).line).toBe('Too many blank days to read this fairly.')
  })
})

describe('how far', () => {
  test('weeks 1 to 3: the weeks to the planned finish', () => {
    const f = howFar(ctxOf(who('lose', { target: 80, dateMode: 'pick', byDate: week(12, 3) }), base(), week(2)))
    // The start check is open: the tape is due
    expect(f).toMatchObject({ big: '12 weeks', small: 'to late January', total: 12, week: 2, right: 'Tape due' })
    const done = withPart(base(), 'start', 'waist', tapePart([88, 88], week(1, 1)))
    expect(howFar(ctxOf(who('lose', { target: 80, dateMode: 'pick', byDate: week(12, 3) }), done, week(2))).right).toBe('Tape 23 Nov')
    // The start day: the start check is due tomorrow
    expect(howFar(ctxOf(who('recomp', { dateMode: 'pick', byDate: week(12) }), base(), START)).right).toBe('Tape 3 Nov')
    // Setup the evening before the start: due on the start day itself
    expect(howFar(ctxOf(who('recomp', { dateMode: 'pick', byDate: week(12) }), { ...base(), joined: addDays(START, -1) }, addDays(START, -1))).right).toBe('Tape 2 Nov')
    expect(howFar(ctxOf(who('lose', { target: 80, waistKnown: false, dateMode: 'pick', byDate: week(12, 3) }), base(), week(2))).right).toBe('First weigh-in counts')
  })
  test('losing fat, picked: the kilos to go, and where the date moved', () => {
    const j = weekly([90, 89.5, 89, 88.5])
    const f = howFar(ctxOf(who('lose', { target: 80, startKg: 90, dateMode: 'pick', byDate: week(12) }), j, week(5)))
    expect(f.big).toBe('8.5 kg')
    expect(f.small).toBe('to go')
    expect(f.right).toMatch(/^(Early|Mid|Late) \w+( \d{4})?, was (early|mid|late) January$/)
  })
  test('losing fat, his own date: the date, and the kilos by then', () => {
    const f = howFar(ctxOf(who('lose', { target: 80, startKg: 90, dateMode: 'fixed', byDate: week(12) }), weekly([90, 89.5, 89, 88.5]), week(5)))
    expect(f.big).toBe('18 January')
    expect(f.small).toMatch(/^\d+ to \d+ kg by then$/)
  })
  test("both: what's left of the waist range; about there at or past it", () => {
    const a = who('recomp', { startKg: 90, dateMode: 'pick', byDate: week(13) })
    let j = withPart(base(), 'start', 'waist', tapePart([88, 88], week(1, 1)))
    const whole = howFar(ctxOf(a, j, week(5)))
    expect(whole.big).toMatch(/cm$/)
    expect(whole.small).toMatch(/^by (early|mid|late) \w+$/)
    j = withPart(j, week(4), 'waist', tapePart([78, 78], week(4)))
    expect(howFar(ctxOf(a, j, week(5)))).toMatchObject({ big: 'About there', small: 'at the 23 November check' })
  })
  test('building muscle: kilos to gain; stay fit: weeks to the date', () => {
    expect(howFar(ctxOf(who('muscle', { weight: 70, startKg: 70, dateMode: 'pick', byDate: week(13) }), weekly([70, 70.3, 70.6, 70.9]), week(5))).small).toBe('to gain')
    expect(howFar(ctxOf(who('steady', { byDate: week(13) }), base(), week(5))).big).toBe('8 weeks')
  })
})

describe('the header', () => {
  test('"Last week" comes from the date How far shows, never from the logs', () => {
    // His own date 3 days away, with blank days behind him that the old logs-based date would have added on
    const a = who('lose', { target: 80, startKg: 90, dateMode: 'fixed', byDate: week(6, 3) })
    const j = fill(base(), week(6), week(6, 1), () => day(MEALS))
    expect(header(ctxOf(a, j, week(6), 14 * 60)).big).toBe('Last week')
  })
})

describe('the log weight row', () => {
  test('his newest weigh-in, or none yet', () => {
    expect(newestWeight(base(), week(2))).toBe('None yet')
    expect(newestWeight(weekly([84.25, 84]), week(2, 3))).toBe('84.0 kg · 9 Nov')
  })
})
