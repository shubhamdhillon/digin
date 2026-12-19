/* The honest promise at the end of setup: every wording case, the healthy-weight floor, an unknown waist,
   pace moving only the date, and a fixed date that never moves. */
import { describe, expect, test } from 'vitest'
import { defaultAnswers, type Answers } from './answers'
import { dateDraft, dateModeOf, finishOf, keepText, sameFinishAnswer, weeklyOf, whenText, withFinish } from './finish'
import { addDays, daysBetween } from '../today/log'

const TODAY = '2026-12-19'
const DATE = '2027-03-14'   // a fixed date he has in mind

/** A man of 90 kg, 175 cm, waist 100 cm, on an uploaded plan of 1,900 a day */
const person = (more: Partial<Answers> = {}): Answers => ({
  ...defaultAnswers, goal: 'lose', sex: 'male', age: 32, height: 175, weight: 90, waist: 100, waistUnit: 'cm',
  workday: 'sitting', steps: 'some', planSource: 'upload', myCalories: 1900, myProtein: 140, myWorkoutDays: 3,
  ...more,
})
const fixed = (more: Partial<Answers> = {}) => person({ dateMode: 'fixed', byDate: DATE, ...more })
const pick = (more: Partial<Answers> = {}) => person({ dateMode: 'pick', ...more })
const lines = (a: Answers) => { const f = finishOf(a, TODAY)!; return [f.lead, f.big, f.sub] }

describe('lose fat, fixed date', () => {
  test('by the date: the plan\'s weekly loss for the weeks left, as a range, with the waist', () => {
    const a = fixed()
    const kg = (daysBetween(TODAY, DATE) / 7) * weeklyOf(a)
    const lo = Math.floor(kg * 0.8), hi = Math.ceil(kg * 1.2)
    expect(lines(a)).toEqual([
      'By 14 March, you can lose',
      `${lo}–${hi} kg`,
      `and ${Math.floor(lo * 0.7)}–${hi} cm off your waist`,
    ])
    expect(finishOf(a, TODAY)!.date).toBeNull()
  })

  test('a plan that doesn\'t cut: he stays at about his weight, no waist line', () => {
    expect(lines(fixed({ myCalories: 3600 }))).toEqual(["By 14 March, you'll stay at about", '90 kg', ''])
  })

  test('measured in inches: the waist line in whole inches', () => {
    expect(lines(fixed({ waistUnit: 'in' }))[2]).toMatch(/^and \d+–\d+ in off your waist$/)
  })
})

describe('lose fat, the app picks', () => {
  test('the amount from the waist, a month-part date, and the waist above half the height', () => {
    const a = pick()
    const f = finishOf(a, TODAY)!
    // Waist 100, half the height 87.5: 12.5 cm over, × 1.2 = 15 kg
    expect(f.big).toBe('15 kg')
    expect(f.sub).toBe('and 13 cm off your waist')
    expect(f.date).toBe(addDays(TODAY, Math.ceil((15 / weeklyOf(a)) * 7)))
    expect(f.lead).toBe(`By ${whenText(f.date!, TODAY, false)}, you can lose`)
    expect(f.lead).toMatch(/^By (early|mid|late) [A-Z][a-z]+( \d{4})?, you can lose$/)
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

  test('a plan that doesn\'t cut: it keeps him at about his weight, the date falls back to 12 weeks', () => {
    const f = finishOf(pick({ myCalories: 3600 }), TODAY)!
    expect([f.lead, f.big, f.sub]).toEqual(['This plan keeps you at about', '90 kg', ''])
    expect(withFinish(pick({ myCalories: 3600 }), TODAY).byDate).toBe(addDays(TODAY, 84))
  })

  test('on a made plan, pace changes the date but never the kilos', () => {
    const made = (pace: Answers['pace']) => finishOf(pick({ planSource: 'make', pace }), TODAY)!
    const easy = made('easy'), steady = made('steady'), hard = made('hard')
    expect(new Set([easy.big, steady.big, hard.big]).size).toBe(1)
    expect(easy.date! > steady.date!).toBe(true)
    expect(steady.date! > hard.date!).toBe(true)
    expect(steady.paces!.map(p => p.name)).toEqual(['Easy', 'Steady', 'Hard'])
    expect(steady.paces![2].when).toBe(whenText(hard.date!, TODAY, false).replace(/^./, c => c.toUpperCase()))
  })

  test('an uploaded plan gets no pace control: its calories set the pace', () => {
    expect(finishOf(pick(), TODAY)!.paces).toBeUndefined()
  })

  test('saved: the finish as the date, and the start weight minus the amount as the goal weight', () => {
    const a = withFinish(pick({ startKg: 92 }), TODAY)
    expect(a.byDate).toBe(finishOf(pick({ startKg: 92 }), TODAY)!.date)
    expect(a.target).toBe(77)
  })
})

describe('lose fat and build muscle, build muscle', () => {
  test('lose fat and build muscle: 12 weeks, 0.25% to 0.5% of his weight a week, with the waist', () => {
    // 12 weeks × 0.25% to 0.5% of 90 kg: 2.7 to 5.4 kg
    expect(lines(person({ goal: 'recomp', dateMode: 'pick' }))).toEqual(['In 12 weeks, you can lose', '2–6 kg', 'and 1–6 cm off your waist'])
  })

  test('with a fixed date it reads by that date', () => {
    expect(lines(person({ goal: 'recomp', dateMode: 'fixed', byDate: DATE }))[0]).toBe('By 14 March, you can lose')
  })

  test('build muscle: gained, and no waist line', () => {
    expect(lines(person({ goal: 'muscle', dateMode: 'pick' }))).toEqual(['In 12 weeks, you can gain', '2–6 kg', ''])
  })

  test('stay fit has no finish to promise, and gets a review date 12 weeks out', () => {
    expect(finishOf(person({ goal: 'steady' }), TODAY)).toBeNull()
    expect(withFinish(person({ goal: 'steady' }), TODAY).byDate).toBe(addDays(TODAY, 84))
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
  const kgWeek = (n: number) => (Math.round(n * 10) / 10).toFixed(1)

  test('lose fat, the app picks, a made plan: the pace he chose', () => {
    expect(finishOf(pick({ planSource: 'make', pace: 'steady' }), TODAY)!.why).toBe('At a steady pace, about 0.7 kg a week')
    expect(finishOf(pick({ planSource: 'make', pace: 'easy' }), TODAY)!.why).toBe('At an easy pace, about 0.5 kg a week')
    expect(finishOf(pick({ planSource: 'make', pace: 'hard' }), TODAY)!.why).toBe('At a hard pace, about 0.9 kg a week')
  })

  test("lose fat, a fixed date or an uploaded plan: the plan's own pace", () => {
    const a = fixed()
    expect(finishOf(a, TODAY)!.why).toBe(`At your plan's pace, about ${kgWeek(weeklyOf(a))} kg a week`)
    expect(finishOf(pick(), TODAY)!.why).toBe(`At your plan's pace, about ${kgWeek(weeklyOf(pick()))} kg a week`)
    expect(finishOf(fixed({ planSource: 'make', pace: 'hard' }), TODAY)!.why).toMatch(/^At your plan's pace, about \d\.\d kg a week$/)
  })

  test('lose fat and build muscle, build muscle: 0.25% to 0.5% of his weight a week', () => {
    // 90 kg: 0.225 to 0.45
    expect(finishOf(person({ goal: 'recomp', dateMode: 'pick' }), TODAY)!.why).toBe('About 0.2–0.5 kg a week')
    expect(finishOf(person({ goal: 'muscle', dateMode: 'pick', weight: 60 }), TODAY)!.why).toBe('About 0.2–0.3 kg a week')
  })

  test('one number when the ends meet', () => {
    // 20 kg: 0.05 to 0.1 a week. Both read 0.1 (a rate never reads below 0.1), so one number
    expect(finishOf(person({ goal: 'muscle', dateMode: 'pick', weight: 20 }), TODAY)!.why).toBe('About 0.1 kg a week')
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
    // Working out the new finish to show it saves nothing: what he has stays as it was
    const before = JSON.stringify(picked)
    finishOf(withFinish({ ...picked, dateMode: 'fixed', byDate: DATE }, TODAY), TODAY)
    expect(JSON.stringify(picked)).toBe(before)
  })
})
