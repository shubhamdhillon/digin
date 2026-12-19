/* The tape check: who gets which part, the schedule, the readings, the result's words, and two phones merging. */
import { describe, expect, test } from 'vitest'
import { defaultAnswers, type Answers } from '../onboarding/answers'
import { mergeJournal, stampJournal } from './merge'
import { addDays, type Journal, type LiftSet } from './log'
import { withWeight } from './weight'
import {
  apartText, cardLine, cardTitle, changeLimit, changeWord, keptValue, lastCheck, liftMove, liftsMove, needsThird, openCheck,
  nextCheck, readLength, startDue, resultHead, savedDay, savedPart, resultRows, shown, tapePart, tapeParts, typedOf, weightFirst, withArmSide, withLiftNames, withPart,
} from './tape'

const START = '2026-11-02'   // a Monday: week 1
const week = (n: number, day = 0) => addDays(START, (n - 1) * 7 + day)
const base = (): Journal => ({ start: START, joined: START, days: {} })
const who = (goal: Answers['goal'], more: Partial<Answers> = {}): Answers => ({ ...defaultAnswers, goal, waistUnit: 'cm', weighIn: 'mon', ...more })
const IN = 2.54
const fmt = (d: string) => d

/** A start check with every part a muscle goal gets, saved on a day */
const startDone = (j: Journal, day: string) => {
  let out = withPart(j, 'start', 'waist', tapePart([88, 88], day))
  out = withPart(out, 'start', 'arm', tapePart([34, 34], day))
  return withPart(out, 'start', 'lifts', { sets: [{ name: 'Bench press', kg: 60, reps: 8 }, { name: 'Squat', kg: 80, reps: 6 }], day })
}

describe('which parts each goal gets', () => {
  test('waist for lose; waist, arm and lifts for recomp and muscle; nothing for steady and better', () => {
    expect(tapeParts(who('lose'), base())).toEqual(['waist'])
    expect(tapeParts(who('recomp'), base())).toEqual(['waist', 'arm', 'lifts'])
    expect(tapeParts(who('muscle'), base())).toEqual(['waist', 'arm', 'lifts'])
    expect(tapeParts(who('steady'), base())).toEqual([])
    expect(tapeParts(who('better'), base())).toEqual([])
  })
  test('no tape: lifts only; no tape and losing: nothing', () => {
    expect(tapeParts(who('muscle', { waistKnown: false }), base())).toEqual(['lifts'])
    expect(tapeParts(who('lose', { waistKnown: false }), base())).toEqual([])
  })
  test("'I don't lift' takes the lifts away for good", () => {
    expect(tapeParts(who('recomp'), withLiftNames(base(), null))).toEqual(['waist', 'arm'])
  })
  test('steady and better never get a check or a card', () => {
    expect(openCheck(who('steady'), base(), week(5))).toBeNull()
  })
})

describe('the schedule', () => {
  const a = who('recomp')
  test('the start check: not on the start day, due from the day after, until done', () => {
    expect(openCheck(a, base(), START)).toBeNull()
    expect(openCheck(a, base(), week(1, 1))).toEqual({ key: 'start', week: null, missing: ['waist', 'arm', 'lifts'] })
    expect(openCheck(a, startDone(base(), week(1, 1)), week(1, 2))).toBeNull()
  })
  test('setup the evening before the start: due on the start day, its first morning', () => {
    const j = { ...base(), joined: addDays(START, -1) }
    expect(startDue(j)).toBe(START)
    expect(openCheck(a, j, addDays(START, -1))).toBeNull()
    expect(openCheck(a, j, START)?.key).toBe('start')
  })
  test('setup on the start morning: due the day after, as before', () => {
    expect(startDue(base())).toBe(week(1, 1))
  })
  test('an account already past it: due now, and stays due while nothing is saved, past week 4', () => {
    expect(openCheck(a, base(), week(9, 3))?.key).toBe('start')
  })
  test("week 4's check is due from its Monday", () => {
    const j = startDone(base(), week(1, 1))
    expect(openCheck(a, j, week(4, -1))).toBeNull()
    expect(nextCheck(j, week(4, -1))).toEqual({ key: week(4), week: 4 })
    expect(openCheck(a, j, week(4))).toEqual({ key: week(4), week: 4, missing: ['waist', 'arm', 'lifts'] })
    expect(nextCheck(j, week(4))).toEqual({ key: week(8), week: 8 })
    expect(cardTitle({ week: 4 })).toBe('Week 4 tape check')
    expect(cardTitle({ week: null })).toBe('Start check')
  })
  test('less than 14 days after the start waist: week 4 is skipped, week 8 comes due', () => {
    // Start waist on week 2's Saturday: week 4's Monday is 9 days later
    const j = startDone(base(), week(2, 5))
    expect(openCheck(a, j, week(4))).toBeNull()
    expect(openCheck(a, j, week(7, 6))).toBeNull()
    expect(openCheck(a, j, week(8))?.key).toBe(week(8))
  })
  test('with no start waist, the 14 days count from its first saved part', () => {
    const lifter = who('muscle', { waistKnown: false })
    const j = withPart(base(), 'start', 'lifts', { sets: [{ name: 'Squat', kg: 80, reps: 6 }, { name: 'Rows', kg: 40, reps: 10 }], day: week(2, 5) })
    expect(openCheck(lifter, j, week(4))).toBeNull()
    expect(openCheck(lifter, j, week(8))?.key).toBe(week(8))
  })
  test('a check stays open until every part is saved', () => {
    let j = startDone(base(), week(1, 1))
    j = withPart(j, week(8), 'waist', tapePart([87, 87], week(8)))
    expect(openCheck(a, j, week(9))).toEqual({ key: week(8), week: 8, missing: ['arm', 'lifts'] })
    j = withPart(j, week(8), 'arm', tapePart([34, 34], week(9)))
    expect(cardLine(openCheck(a, j, week(9))!.missing)).toBe('Two lifts left.')
    expect(cardLine(['waist', 'arm', 'lifts'])).toBe('2 minutes. Before breakfast.')
  })
  test('the start check, begun but not finished, closes as it stands when week 4 comes due', () => {
    const j = withPart(base(), 'start', 'waist', tapePart([88, 88], week(1, 1)))
    expect(openCheck(a, j, week(3, 6))?.key).toBe('start')
    expect(openCheck(a, j, week(4))?.key).toBe(week(4))
  })
  test('an unfinished check closes when the next one comes due', () => {
    let j = startDone(base(), week(1, 1))
    j = withPart(j, week(8), 'waist', tapePart([87, 87], week(8)))
    expect(openCheck(a, j, week(11, 6))?.key).toBe(week(8))
    expect(openCheck(a, j, week(12))?.key).toBe(week(12))
  })
  test('Journey\'s last tape check: the latest with anything saved', () => {
    let j = startDone(base(), week(1, 1))
    j = withPart(j, week(4), 'waist', tapePart([87, 87], week(4, 1)))
    expect(lastCheck(j)).toEqual({ key: week(4), day: week(4, 1) })
  })
})

describe('the weight step first', () => {
  const a = who('lose')
  test('no weight today, and the weigh-in card would show: asked', () => {
    expect(weightFirst(a, withWeight(base(), week(1, 3), 90), week(2))).toBe(true)
  })
  test('no weight today, the newest over 6 days old: asked; 6 days: not', () => {
    const fri = who('lose', { weighIn: 'fri' })
    const j = withWeight(base(), week(2, 1), 90)   // a Tuesday
    expect(weightFirst(fri, j, week(3))).toBe(false)      // 6 days
    expect(weightFirst(fri, j, week(3, 1))).toBe(true)    // 7 days
  })
  test('a weight already saved today: never asked', () => {
    expect(weightFirst(a, withWeight(base(), week(2), 90), week(2))).toBe(false)
  })
})

describe('the readings', () => {
  test('kept: the average of two, the middle of three', () => {
    expect(keptValue([88, 89])).toBe(88.5)
    expect(keptValue([88, 91, 89])).toBe(89)
    expect(keptValue([91, 88, 88.5])).toBe(88.5)
  })
  test('a third reading: more than 1 cm apart in cm', () => {
    expect(needsThird(88, 89, 'cm')).toBe(false)
    expect(needsThird(88, 89.5, 'cm')).toBe(true)
    expect(apartText(88, 89.5, 'cm')).toBe('1.5 cm apart. Measure once more.')
  })
  test('a third reading: more than 0.5 in apart in inches', () => {
    expect(needsThird(34 * IN, 34.5 * IN, 'in')).toBe(false)
    expect(needsThird(34 * IN, 34.75 * IN, 'in')).toBe(true)
    expect(apartText(34 * IN, 34.75 * IN, 'in')).toBe('0.75 in apart. Measure once more.')
  })
  test('typed: one decimal in cm, two in inches, in range; nothing snapped', () => {
    expect(readLength('88.3', 'cm', 'waist')).toBe(88.3)
    expect(readLength('88.25', 'cm', 'waist')).toBeNull()
    expect(readLength('34.25', 'in', 'waist')).toBeCloseTo(34.25 * IN)
    expect(readLength('49', 'cm', 'waist')).toBeNull()
    expect(readLength('201', 'cm', 'waist')).toBeNull()
    expect(readLength('14', 'cm', 'arm')).toBeNull()
    expect(readLength('34', 'cm', 'arm')).toBe(34)
    expect(typedOf(34.25 * IN, 'in')).toBe('34.25')
  })
  test('shown to the nearest 0.5 cm or 0.25 in', () => {
    expect(shown(88.3, 'cm')).toBe(88.5)
    expect(shown(88.2, 'cm')).toBe(88)
    expect(shown(34.1 * IN, 'in')).toBe(34)
    expect(shown(34.2 * IN, 'in')).toBe(34.25)
  })
})

describe('the change words', () => {
  test('waist: counts from 2 cm, 1 in', () => {
    expect(changeWord(88, 86, 'cm', changeLimit('waist', 'cm', false))).toEqual({ text: '2 cm down', same: false })
    expect(changeWord(88, 86.5, 'cm', changeLimit('waist', 'cm', false))).toEqual({ text: 'About the same', same: true })
    expect(changeWord(88, 90, 'cm', changeLimit('waist', 'cm', false)).text).toBe('2 cm up')
    expect(changeWord(34 * IN, 33 * IN, 'in', changeLimit('waist', 'in', false)).text).toBe('1 in down')
    expect(changeWord(34 * IN, 33.25 * IN, 'in', changeLimit('waist', 'in', false)).text).toBe('About the same')
  })
  test('waist with an evening reading: counts from 3 cm, 1.25 in', () => {
    expect(changeWord(88, 85.5, 'cm', changeLimit('waist', 'cm', true)).text).toBe('About the same')
    expect(changeWord(88, 85, 'cm', changeLimit('waist', 'cm', true)).text).toBe('3 cm down')
    expect(changeWord(34 * IN, 33 * IN, 'in', changeLimit('waist', 'in', true)).text).toBe('About the same')
    expect(changeWord(34 * IN, 32.75 * IN, 'in', changeLimit('waist', 'in', true)).text).toBe('1.25 in down')
  })
  test('arm: counts from 1 cm, 0.5 in', () => {
    expect(changeWord(34, 35, 'cm', changeLimit('arm', 'cm', false)).text).toBe('1 cm up')
    expect(changeWord(34, 34.5, 'cm', changeLimit('arm', 'cm', false)).text).toBe('About the same')
    expect(changeWord(13 * IN, 13.5 * IN, 'in', changeLimit('arm', 'in', false)).text).toBe('0.5 in up')
  })
  test('the result rows: start values only; a later check against the start, with the evening line', () => {
    const a = who('recomp')
    let j = startDone(base(), week(1, 1))
    expect(resultRows(a, j, 'start')).toEqual([
      { id: 'waist', label: 'Waist', value: '88 cm', note: undefined },
      { id: 'arm', label: 'Upper arm', value: '34 cm', note: undefined },
      { id: 'lift0', label: 'Bench press', value: '60 kg × 8' },
      { id: 'lift1', label: 'Squat', value: '80 kg × 6' },
    ])
    expect(resultHead(j, 'start', fmt)).toEqual({ title: 'Start check', line: `${week(1, 1)}. Your starting point.` })
    j = withPart(j, week(4), 'waist', tapePart([86, 86], week(4), true))
    j = withPart(j, week(4), 'arm', tapePart([34.5, 34.5], week(4)))
    const rows = resultRows(a, j, week(4))
    expect(rows[0]).toEqual({ id: 'waist', label: 'Waist', value: '88 → 86 cm', word: 'About the same', quiet: true, note: 'One of these was an evening reading.' })
    expect(rows[1]).toEqual({ id: 'arm', label: 'Upper arm', value: '34 → 34.5 cm', word: 'About the same', quiet: true, note: undefined })
    expect(resultHead(j, week(4), fmt)).toEqual({ title: 'Week 4 check', line: `${week(1, 1)} to ${week(4)}` })
  })
  test('a part the start check lacks: compared with the earliest that has it, or nothing to compare yet', () => {
    const a = who('recomp')
    let j = withPart(base(), 'start', 'waist', tapePart([88, 88], week(1, 1)))
    j = withPart(j, week(4), 'arm', tapePart([34, 34], week(4)))
    expect(resultRows(a, j, week(4))[0].note).toBe('Nothing to compare yet. This is your starting point.')
    j = withPart(j, week(8), 'arm', tapePart([35, 35], week(8)))
    expect(resultRows(a, j, week(8))[0]).toMatchObject({ value: '34 → 35 cm', word: '1 cm up' })
  })
  test('weight row: from the start weight to the trend, Held within 1 kg', () => {
    const a = who('lose', { startKg: 84 })
    let j = withPart(base(), 'start', 'waist', tapePart([88, 88], week(1, 1)))
    j = withPart(j, week(4), 'waist', tapePart([86, 86], week(4)))
    j = [84, 83.8, 83.6].reduce((acc, kg, i) => withWeight(acc, week(i + 2), kg), j)
    expect(resultRows(a, j, week(4)).find(r => r.id === 'weight')).toMatchObject({ word: 'Held', quiet: true })
    expect(resultRows(a, j, week(4)).find(r => r.id === 'weight')!.value).toMatch(/^84\.0 → 83\.\d kg$/)
    j = [82, 81.5, 81].reduce((acc, kg, i) => withWeight(acc, week(i + 5), kg), j)
    expect(resultRows(a, j, week(4)).find(r => r.id === 'weight')!.word).toMatch(/^\d\.\d kg down$/)
  })
})

describe('the lift rules', () => {
  const s = (kg: number | undefined, reps: number): LiftSet => ({ name: 'Bench press', kg, reps })
  test('heavier at the same or more reps: up; the reverse: down', () => {
    expect(liftMove(s(60, 8), s(62.5, 8))).toBe('up')
    expect(liftMove(s(60, 8), s(62.5, 9))).toBe('up')
    expect(liftMove(s(60, 8), s(62.5, 7))).toBe('same')
    expect(liftMove(s(60, 8), s(57.5, 8))).toBe('down')
    expect(liftMove(s(60, 8), s(57.5, 9))).toBe('same')
  })
  test('the same weight: 2 or more reps either way', () => {
    expect(liftMove(s(60, 8), s(60, 10))).toBe('up')
    expect(liftMove(s(60, 8), s(60, 9))).toBe('same')
    expect(liftMove(s(60, 8), s(60, 6))).toBe('down')
  })
  test('bodyweight: 2 or more reps either way', () => {
    expect(liftMove(s(undefined, 8), s(undefined, 10))).toBe('up')
    expect(liftMove(s(undefined, 8), s(undefined, 7))).toBe('same')
    expect(liftMove(s(undefined, 8), s(undefined, 6))).toBe('down')
  })
  test('both together: up with none down, down with none up, otherwise the same', () => {
    expect(liftsMove(['up', 'same'])).toBe('up')
    expect(liftsMove(['down', 'same'])).toBe('down')
    expect(liftsMove(['up', 'down'])).toBe('same')
    expect(liftsMove(['same', 'same'])).toBe('same')
  })
  test('the lifts row and its line; different names: nothing to compare yet', () => {
    const a = who('recomp')
    let j = startDone(base(), week(1, 1))
    j = withPart(j, week(4), 'lifts', { sets: [{ name: 'Bench press', kg: 62.5, reps: 8 }, { name: 'Squat', kg: 80, reps: 7 }], day: week(4) })
    expect(resultRows(a, j, week(4)).find(r => r.id === 'lifts')).toEqual({
      id: 'lifts', label: 'Lifts', word: 'Up', quiet: false, note: 'Bench press +2.5 kg · Squat +1 rep',
    })
    j = withPart(j, week(8), 'lifts', { sets: [{ name: 'Deadlift', kg: 100, reps: 5 }, { name: 'Squat', kg: 80, reps: 7 }], day: week(8) })
    expect(resultRows(a, j, week(8)).find(r => r.id === 'lifts')!.note).toBe('Nothing to compare yet.')
  })
})

describe('two phones', () => {
  test('per check and per part, the newest change wins', () => {
    const j0 = base()
    // Phone A saves the waist, phone B the arm, of the same check: both are kept
    const a1 = stampJournal(j0, withPart(j0, 'start', 'waist', tapePart([88, 88], week(1, 1))), 1000)
    const b1 = stampJournal(j0, withPart(j0, 'start', 'arm', tapePart([34, 34], week(1, 1))), 2000)
    const m = mergeJournal(a1, b1)
    expect(m.checks!.start.waist!.value).toBe(88)
    expect(m.checks!.start.arm!.value).toBe(34)
    // Both correct the waist: the later one wins, on either phone
    const a2 = stampJournal(m, withPart(m, 'start', 'waist', tapePart([87, 87], week(1, 1))), 3000)
    const b2 = stampJournal(m, withPart(m, 'start', 'waist', tapePart([86, 86], week(1, 1))), 4000)
    expect(mergeJournal(a2, b2).checks!.start.waist!.value).toBe(86)
    expect(mergeJournal(b2, a2).checks!.start.waist!.value).toBe(86)
    expect(mergeJournal(a2, b2).checks!.start.arm!.value).toBe(34)
  })
  test('which arm and the lift names: the newest wins', () => {
    const j0 = base()
    const a1 = stampJournal(j0, withArmSide(withLiftNames(j0, ['Squat', 'Rows']), 'left'), 1000)
    const b1 = stampJournal(j0, withArmSide(j0, 'right'), 2000)
    const m = mergeJournal(a1, b1)
    expect(m.tape!.arm!.side).toBe('right')
    expect(m.tape!.lifts!.names).toEqual(['Squat', 'Rows'])
  })
  test('a part saved again unchanged keeps its time', () => {
    const j0 = base()
    const a1 = stampJournal(j0, withPart(j0, 'start', 'waist', tapePart([88, 88], week(1, 1))), 1000)
    const a2 = stampJournal(a1, withPart(a1, 'start', 'arm', tapePart([34, 34], week(1, 1))), 5000)
    expect(a2.checks!.start.waist!.t).toBe(1000)
    expect(a2.checks!.start.arm!.t).toBe(5000)
  })
})

describe('correcting, or measuring again', () => {
  const TODAY = '2026-12-19'
  const morning = tapePart([88, 88], week(4))
  const evening = tapePart([88, 88], week(4), true)
  test('a correction keeps the day and the evening mark, whenever it is made', () => {
    expect(savedPart(morning, [87, 87], TODAY, true, false)).toEqual({ readings: [87, 87], value: 87, day: week(4) })
    expect(savedPart(evening, [87, 87], TODAY, false, false)).toEqual({ readings: [87, 87], value: 87, day: week(4), late: true })
  })
  test("'Measure again' takes today's day and the mark from now", () => {
    expect(savedPart(morning, [86, 86.5], TODAY, true, true)).toEqual({ readings: [86, 86.5], value: 86.25, day: TODAY, late: true })
    // A morning re-measure clears an old evening mark
    expect(savedPart(evening, [86, 86], TODAY, false, true)).toEqual({ readings: [86, 86], value: 86, day: TODAY })
  })
  test('the upper arm never gets a mark (the caller passes false)', () => {
    expect(savedPart(tapePart([34, 34], week(4)), [35, 35], TODAY, false, true).late).toBeUndefined()
  })
  test('lifts: a correction keeps the day, measuring again takes today', () => {
    expect(savedDay({ day: week(4) }, TODAY, false)).toBe(week(4))
    expect(savedDay({ day: week(4) }, TODAY, true)).toBe(TODAY)
    expect(savedDay(undefined, TODAY, false)).toBe(TODAY)
  })
})
