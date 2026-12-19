/* The honest promise: every wording case, the healthy-weight floor, an unknown waist, the pace step (each option from
   the calories it really sets), ranges that never show 0, and a fixed date that never moves. */
import { describe, expect, test } from 'vitest'
import { defaultAnswers, type Answers, type Pace } from './answers'
import {
  dateDraft, dateModeOf, finishOf, keepText, paceOptions, paceTiles, pickedPace, planCaloriesOf, rangeText,
  sameFinishAnswer, weeklyRate, whenText, withFinish,
} from './finish'
import { buildPlan, burnOf } from './plan'
import { madeAnswers, makeTargets, paceCalories } from '../lib/makePlan'
import { addDays, daysBetween } from '../today/log'

const TODAY = '2026-12-19'
const DATE = '2027-03-14'   // a fixed date he has in mind
const WEEKS = daysBetween(TODAY, DATE) / 7

/** A man of 90 kg, 175 cm, waist 100 cm, on an uploaded plan of 1,900 a day */
const person = (more: Partial<Answers> = {}): Answers => ({
  ...defaultAnswers, goal: 'lose', sex: 'male', age: 32, height: 175, weight: 90, waist: 100, waistUnit: 'cm',
  workday: 'sitting', steps: 'some', planSource: 'upload', myCalories: 1900, myProtein: 140, myWorkoutDays: 3,
  ...more,
})
const fixed = (more: Partial<Answers> = {}) => person({ dateMode: 'fixed', byDate: DATE, ...more })
const pick = (more: Partial<Answers> = {}) => person({ dateMode: 'pick', ...more })
/** The same man at the pace step: a plan the app will make, not made yet */
const making = (more: Partial<Answers> = {}) => person({ planSource: 'make', myCalories: undefined, dateMode: 'pick', ...more })
const lines = (a: Answers) => { const f = finishOf(a, TODAY)!; return [f.lead, f.big, f.sub] }
const rateOf = (a: Answers, pace?: Pace) => weeklyRate(a, planCaloriesOf(a, pace))

describe('lose fat, fixed date', () => {
  test("by the date: the plan's weekly loss for the weeks left, as a range, with the waist", () => {
    const a = fixed()
    const f = finishOf(a, TODAY)!
    expect(f.lead).toBe('By 14 March, you can lose')
    expect(f.big).toBe(rangeText(WEEKS * rateOf(a), 'kg'))
    expect(f.big).toMatch(/^\d+ to \d+ kg$/)
    expect(f.sub).toMatch(/^and \d+ to \d+ cm off your waist$/)
    expect(f.date).toBeNull()
  })

  test("a plan that doesn't cut: he stays at about his weight, no waist line", () => {
    expect(lines(fixed({ myCalories: 3600 }))).toEqual(["By 14 March, you'll stay at about", '90 kg', ''])
  })

  test('measured in inches: the waist line in whole inches', () => {
    expect(lines(fixed({ waistUnit: 'in' }))[2]).toMatch(/^and \d+ to \d+ in off your waist$/)
  })
})

describe('lose fat, the app picks', () => {
  test('the amount from the waist, a month-part date, and the waist above half the height', () => {
    const a = pick()
    const f = finishOf(a, TODAY)!
    // Waist 100, half the height 87.5: 12.5 cm over, × 1.2 = 15 kg
    expect(f.big).toBe('15 kg')
    expect(f.sub).toBe('and 13 cm off your waist')
    expect(f.date).toBe(addDays(TODAY, Math.ceil((15 / rateOf(a)) * 7)))
    expect(f.lead).toBe(`By ${whenText(f.date!, TODAY, false)}, you can lose`)
    expect(f.target).toBe(75)
  })

  test('waist already under half the height: 5% of his weight, no waist line', () => {
    expect(lines(pick({ waist: 85 }))).toEqual([expect.stringMatching(/you can lose$/), '5 kg', ''])
  })

  test('unknown waist: 7.5% of his weight, no waist line', () => {
    const f = finishOf(pick({ waistKnown: false }), TODAY)!
    expect(f.big).toBe('7 kg')
    expect(f.sub).toBe('')
  })

  test('never below a healthy weight for his height (BMI 18.5)', () => {
    // 175 cm: BMI 18.5 is 56.7 kg, so 57. At 60 kg only 3 kg is left.
    const f = finishOf(pick({ weight: 60 }), TODAY)!
    expect(f.big).toBe('3 kg')
    expect(f.target).toBe(57)
  })

  test('under 1 kg above the floor: already at a healthy weight, no goal weight, 12 weeks', () => {
    const f = finishOf(pick({ weight: 57.5 }), TODAY)!
    expect([f.lead, f.big, f.sub]).toEqual(["You're already at a healthy weight", '57.5 kg', 'Lose fat and build muscle may suit you better'])
    expect(f.target).toBeNull()
    expect(f.date).toBe(addDays(TODAY, 84))
  })

  test("a plan that doesn't cut: it keeps him at about his weight, the date falls back to 12 weeks", () => {
    const f = finishOf(pick({ myCalories: 3600 }), TODAY)!
    expect([f.lead, f.big, f.sub]).toEqual(['This plan keeps you at about', '90 kg', ''])
    expect(withFinish(pick({ myCalories: 3600 }), TODAY).byDate).toBe(addDays(TODAY, 84))
  })

  test('saved: the finish as the date, and the start weight minus the amount as the goal weight', () => {
    const a = withFinish(pick({ startKg: 92 }), TODAY)
    expect(a.byDate).toBe(finishOf(pick({ startKg: 92 }), TODAY)!.date)
    expect(a.target).toBe(77)
  })
})

describe('lose fat and build muscle, build muscle', () => {
  test('lose fat and build muscle: the rate for 12 weeks, with the waist', () => {
    const a = making({ goal: 'recomp', pace: 'steady' })
    const f = finishOf(a, TODAY)!
    // Exactly 12 weeks from today, to the day: 19 December + 84 days
    expect(f.lead).toBe('By 13 March, you can lose')
    expect(f.why).toBe(`At a steady pace, about ${(Math.round(rateOf(a) * 10) / 10).toFixed(1)} kg a week`)
    expect(f.big).toBe(rangeText(12 * rateOf(a), 'kg'))
    expect(f.sub).toMatch(/off your waist$/)
  })

  test('with a fixed date it reads by that date', () => {
    expect(lines(making({ goal: 'recomp', dateMode: 'fixed', byDate: DATE }))[0]).toBe('By 14 March, you can lose')
  })

  test('build muscle: gained, and no waist line', () => {
    const a = making({ goal: 'muscle', pace: 'steady' })
    expect(lines(a)).toEqual(['By 13 March, you can gain', rangeText(12 * rateOf(a), 'kg'), ''])
  })

  test('once saved, a muscle goal keeps its end date; choosing "pick one for me" again starts a fresh 12 weeks', () => {
    const a = making({ goal: 'muscle', pace: 'steady', byDate: '2027-02-20' })
    expect(lines(a)[0]).toBe('By 20 February, you can gain')
    expect(lines(a)[1]).toBe(rangeText((daysBetween(TODAY, '2027-02-20') / 7) * rateOf(a), 'kg'))
    expect(withFinish({ ...a, byDate: undefined }, TODAY).byDate).toBe(addDays(TODAY, 84))
  })

  test('an uploaded plan under his burn for building muscle: he stays at about his weight', () => {
    expect(lines(pick({ goal: 'muscle' }))).toEqual(['This plan keeps you at about', '90 kg', ''])
  })

  test('an uploaded plan is capped at 0.5% a week for both, whatever its calories', () => {
    expect(rateOf(pick({ goal: 'recomp', myCalories: 1200 }))).toBe(0.45)
    expect(rateOf(pick({ goal: 'muscle', myCalories: 4000 }))).toBe(0.45)
  })

  test('stay fit has no finish to promise, and gets a review date 12 weeks out', () => {
    expect(finishOf(person({ goal: 'steady' }), TODAY)).toBeNull()
    expect(withFinish(person({ goal: 'steady' }), TODAY).byDate).toBe(addDays(TODAY, 84))
  })
})

describe('the pace changes the real plan', () => {
  test("for each goal, every pace sets the made plan's calories differently", () => {
    for (const [goal, paces] of [['lose', ['easy', 'steady', 'hard']], ['recomp', ['easy', 'steady']], ['muscle', ['easy', 'steady']]] as const) {
      const cals = paces.map(pace => makeTargets(making({ goal, pace })).calories)
      expect(new Set(cals).size).toBe(paces.length)
      expect(paceOptions(making({ goal })).map(o => o.calories)).toEqual(cals)
    }
  })

  test('the tiles show what the plan would really do at each pace', () => {
    const a = making({ goal: 'recomp' })
    const tiles = paceTiles(a, TODAY)
    expect(tiles.map(t => t.name)).toEqual(['Easy', 'Steady'])
    tiles.forEach(t => expect(t.text).toBe(rangeText(12 * weeklyRate(a, paceCalories(a, t.pace)), 'kg')))
  })

  test('100 kg on Steady: never more than 400 under burn for both, or 400 over for building muscle', () => {
    for (const goal of ['recomp', 'muscle'] as const) {
      const a = making({ goal, pace: 'steady', weight: 100 })
      const burn = burnOf(madeAnswers(a))
      const cal = makeTargets(a).calories
      // Uncapped, 0.5% of 100 kg a week would be 550 a day
      expect(Math.abs(cal - burn)).toBeLessThanOrEqual(400)
      expect(Math.abs(cal - burn)).toBeGreaterThan(350)
      expect(goal === 'muscle' ? cal > burn : cal < burn).toBe(true)
      // The tiles, range and why line use the capped rate, from those calories
      const rate = rateOf(a)
      expect(rate).toBeCloseTo((Math.abs(cal - burn) * 7) / 7700, 6)
      expect(rate).toBeLessThan(0.5)
      expect(finishOf(a, TODAY)!.why).toBe(`At a steady pace, about ${(Math.round(rate * 10) / 10).toFixed(1)} kg a week`)
    }
  })

  test('an option raised to the floor shows the floored result, and a duplicate is hidden', () => {
    // A small woman: look for a weight where Hard and Steady both land on the floor and Easy doesn't
    let found: Answers | undefined
    for (let w = 60; w <= 110 && !found; w += 0.5) {
      const a = making({ sex: 'female', age: 30, height: 150, weight: w, waist: 90, steps: 'low', myWorkoutDays: 0 })
      if (paceCalories(a, 'hard') === paceCalories(a, 'steady') && paceCalories(a, 'easy') !== paceCalories(a, 'steady')) found = a
    }
    expect(found).toBeDefined()
    const a = found!
    expect(paceCalories(a, 'steady')).toBe(1200)
    expect(paceOptions(a).map(o => o.pace)).toEqual(['easy', 'steady'])
    // Hard sets the same calories, so it shows as Steady, and Steady's tile is from the floored calories
    expect(pickedPace({ ...a, pace: 'hard' })).toBe('steady')
    const steady = paceTiles(a, TODAY).find(t => t.pace === 'steady')!
    const f = finishOf(a, TODAY, 'steady')!
    expect(steady.text).toBe(whenText(f.date!, TODAY, false).replace(/^./, c => c.toUpperCase()))
    expect(f.date).toBe(addDays(TODAY, Math.ceil((Number(f.big.split(' ')[0]) / weeklyRate(a, 1200)) * 7)))
  })

  test('only one option left: no pace step', () => {
    // Her burn is close to the floor, so every pace lands on it
    const a = making({ sex: 'female', age: 55, height: 150, weight: 52, waist: 80, steps: 'low', myWorkoutDays: 0 })
    expect(paceOptions(a).map(o => o.calories)).toEqual([1200])
  })

  test('losing fat, the app picks: tiles show dates and the kilos stay', () => {
    const a = making({ waist: 100 })
    const tiles = paceTiles(a, TODAY)
    expect(tiles.map(t => t.name)).toEqual(['Easy', 'Steady', 'Hard'])
    tiles.forEach(t => expect(t.text).toMatch(/^(Early|Mid|Late) [A-Z][a-z]+( \d{4})?$/))
    const by = (pace: Pace) => finishOf(a, TODAY, pace)!
    expect(new Set([by('easy').big, by('steady').big, by('hard').big]).size).toBe(1)
    expect(by('easy').date! > by('steady').date!).toBe(true)
    expect(by('steady').date! > by('hard').date!).toBe(true)
  })

  test('losing fat by a fixed date: tiles show kilos and the date stays', () => {
    const a = making({ dateMode: 'fixed', byDate: DATE })
    const tiles = paceTiles(a, TODAY)
    tiles.forEach(t => expect(t.text).toBe(rangeText(WEEKS * weeklyRate(a, paceCalories(a, t.pace)), 'kg')))
    expect(new Set(tiles.map(t => t.text)).size).toBe(3)
    expect(new Set(tiles.map(t => finishOf(a, TODAY, t.pace)!.lead)).size).toBe(1)
  })

  test('no pace step for Stay fit, uploaded plans, or the no-cut health answers', () => {
    expect(paceOptions(making({ goal: 'steady' }))).toEqual([])
    expect(paceOptions(pick())).toEqual([])
    expect(paceOptions(making({ health: ['pregnant'] }))).toEqual([])
    expect(paceOptions(making({ goal: 'recomp', health: ['eating'] }))).toEqual([])
    expect(paceOptions(making({ weight: 57 }))).toEqual([])   // already light for his height
    // Building muscle with those answers keeps the +250 it had
    const m = making({ goal: 'muscle', health: ['pregnant'], pace: 'steady' })
    expect(paceOptions(m)).toEqual([])
    expect(makeTargets(m).calories).toBe(buildPlan(madeAnswers(m)).calories)
  })

  test('older plans with no pace saved keep the rule they were made with', () => {
    for (const goal of ['recomp', 'muscle'] as const) {
      const a = making({ goal })
      expect(makeTargets(a).calories).toBe(buildPlan(madeAnswers(a)).calories)
    }
    // Losing fat with no pace has always meant Steady
    expect(makeTargets(making()).calories).toBe(makeTargets(making({ pace: 'steady' })).calories)
  })
})

describe('ranges', () => {
  test('a range is the weekly rate times the weeks, ×0.8 to ×1.2, each end to the nearest kilo', () => {
    expect(rangeText(5, 'kg')).toBe('4 to 6 kg')
    expect(rangeText(2.2, 'kg')).toBe('2 to 3 kg')
    expect(rangeText(10, 'kg')).toBe('8 to 12 kg')
  })
  test('no range is ever written with a dash: kilos, waist, and the pace tiles', () => {
    for (let n = 0.05; n < 20; n += 0.05) expect(rangeText(n, 'kg')).not.toMatch(/[–-]/)
    const shown = [
      ...lines(fixed()), ...lines(fixed({ waistUnit: 'in' })), ...lines(making({ goal: 'recomp', pace: 'steady' })),
      ...paceTiles(making({ dateMode: 'fixed', byDate: DATE }), TODAY).map(t => t.text),
      ...paceTiles(making({ goal: 'muscle' }), TODAY).map(t => t.text),
    ]
    shown.forEach(line => expect(line).not.toMatch(/[–-]/))
    expect(lines(fixed())[2]).toMatch(/^and \d+ to \d+ cm off your waist$/)
  })
  test('no range ever shows 0', () => {
    expect(rangeText(1, 'kg')).toBe('about 1 kg')
    expect(rangeText(0.5, 'kg')).toBe('up to 1 kg')
    expect(rangeText(0.3, 'kg')).toBe('under 1 kg')
    for (let n = 0.05; n < 12; n += 0.05) expect(rangeText(n, 'kg')).not.toMatch(/(^|\D)0(\D|$)/)
  })
})

describe('a fixed date is his', () => {
  test('it never changes when the plan changes', () => {
    const a = fixed()
    expect(withFinish(a, TODAY).byDate).toBe(DATE)
    expect(withFinish({ ...a, weight: 84, myCalories: 1700, pace: 'hard' }, '2027-01-20').byDate).toBe(DATE)
    expect(withFinish({ ...a, waistKnown: false }, TODAY).target).toBe(a.target)
  })
})

describe('dates in words', () => {
  test('early, mid, late; the exact day for a fixed date', () => {
    expect(whenText('2027-03-04', TODAY, false)).toBe('early March')
    expect(whenText('2027-03-15', TODAY, false)).toBe('mid March')
    expect(whenText('2027-03-21', TODAY, false)).toBe('late March')
    expect(whenText('2027-03-14', TODAY, true)).toBe('14 March')
  })
  test('the year only when it is more than 11 months away', () => {
    expect(whenText('2027-11-15', TODAY, false)).toBe('mid November')
    expect(whenText('2028-03-15', TODAY, false)).toBe('mid March 2028')
  })
})

describe('the why line', () => {
  const kgWeek = (n: number) => Math.max(0.1, Math.round(n * 10) / 10).toFixed(1)

  test('lose fat, the app picks, a made plan: the pace he chose, at the rate its calories set', () => {
    for (const [pace, words] of [['easy', 'an easy pace'], ['steady', 'a steady pace'], ['hard', 'a hard pace']] as const) {
      const a = making({ pace })
      expect(finishOf(a, TODAY)!.why).toBe(`At ${words}, about ${kgWeek(rateOf(a))} kg a week`)
    }
  })

  test("lose fat, a fixed date or an uploaded plan: the plan's own pace", () => {
    expect(finishOf(fixed(), TODAY)!.why).toBe(`At your plan's pace, about ${kgWeek(rateOf(fixed()))} kg a week`)
    expect(finishOf(pick(), TODAY)!.why).toBe(`At your plan's pace, about ${kgWeek(rateOf(pick()))} kg a week`)
    expect(finishOf(making({ dateMode: 'fixed', byDate: DATE, pace: 'hard' }), TODAY)!.why).toMatch(/^At your plan's pace, about \d\.\d kg a week$/)
  })

  test('lose fat and build muscle, build muscle: the same rule as losing fat', () => {
    for (const goal of ['recomp', 'muscle'] as const) {
      const a = making({ goal, pace: 'easy' })
      expect(finishOf(a, TODAY)!.why).toBe(`At an easy pace, about ${kgWeek(rateOf(a))} kg a week`)
      // By a fixed date, or on an uploaded plan: the plan's own pace
      const own = making({ goal, pace: 'easy', dateMode: 'fixed', byDate: DATE })
      expect(finishOf(own, TODAY)!.why).toBe(`At your plan's pace, about ${kgWeek(rateOf(own))} kg a week`)
      const up = pick({ goal, myCalories: goal === 'muscle' ? 3200 : 2000 })
      expect(finishOf(up, TODAY)!.why).toBe(`At your plan's pace, about ${kgWeek(rateOf(up))} kg a week`)
    }
  })

  test('no plain "About … kg a week" line is left', () => {
    for (const goal of ['lose', 'recomp', 'muscle'] as const) {
      for (const a of [making({ goal }), making({ goal, dateMode: 'fixed', byDate: DATE }), pick({ goal, myCalories: 3200 }), pick({ goal })]) {
        const why = finishOf(a, TODAY)!.why
        if (why) expect(why).toMatch(/^At (an easy|a steady|a hard|your plan's) pace, about \d\.\d kg a week$/)
      }
    }
  })

  test("no why line for a plan that doesn't cut, or someone already at a healthy weight", () => {
    expect(finishOf(fixed({ myCalories: 3600 }), TODAY)!.why).toBe('')
    expect(finishOf(pick({ myCalories: 3600 }), TODAY)!.why).toBe('')
    expect(finishOf(pick({ weight: 57.5 }), TODAY)!.why).toBe('')
  })
})

describe("the You page's finish question", () => {
  const old = person({ byDate: DATE })   // an older account: a date and no answer saved

  test("an older account with only a date opens with 'Yes, I have a date' ticked and its date shown", () => {
    expect(old.dateMode).toBeUndefined()
    expect(dateModeOf(old)).toBe('fixed')
    expect(dateDraft(old)).toMatchObject({ dateMode: 'fixed', byDate: DATE })
    expect(dateDraft(pick()).dateMode).toBe('pick')
    // ...and the maths reads it the same way
    expect(finishOf(old, TODAY)!.lead).toBe('By 14 March, you can lose')
    // Setup itself stays empty until he answers
    expect(dateModeOf(person())).toBeUndefined()
  })

  test('the same answer again is nothing changed: no new finish is shown', () => {
    expect(sameFinishAnswer(old, { dateMode: 'fixed', byDate: DATE })).toBe(true)
    expect(sameFinishAnswer(pick({ byDate: '2027-04-15' }), { dateMode: 'pick' })).toBe(true)
    expect(sameFinishAnswer(old, { dateMode: 'fixed', byDate: '2027-04-01' })).toBe(false)
    expect(sameFinishAnswer(old, { dateMode: 'pick' })).toBe(false)
    expect(sameFinishAnswer(pick(), { dateMode: 'fixed', byDate: DATE })).toBe(false)
  })

  test('Keep names the finish as it is worded now, and keeping it leaves the saved answers as they were', () => {
    expect(keepText(old, TODAY)).toBe('Keep 14 March')
    const picked = withFinish(pick(), TODAY)
    expect(keepText(picked, TODAY)).toBe(`Keep ${whenText(picked.byDate!, TODAY, false)}`)
    expect(keepText(picked, TODAY)).toMatch(/^Keep (early|mid|late) /)
    // Building muscle with the app picking: a real date, 12 weeks out, to the day
    expect(keepText(withFinish(making({ goal: 'muscle' }), TODAY), TODAY)).toBe('Keep 13 March')
    // Working out the new finish to show it saves nothing: what he has stays as it was
    const before = JSON.stringify(picked)
    finishOf(withFinish({ ...picked, dateMode: 'fixed', byDate: DATE }, TODAY), TODAY)
    expect(JSON.stringify(picked)).toBe(before)
  })
})
