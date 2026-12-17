/*
  "Can I eat this?": the typing bar on the keyboard, and the answer.

  Words he has had before answer at once. Otherwise send waits for the answer, because the answer is
  the point: the spinner takes the send arrow's place, the header says "Calculating", and after 8 s
  the line above the field says "Taking longer." The rules are in ask.ts.

  The answer: the verdict as the title, the food as a row with its number, then one main button and
  one quiet link (eating is the easy choice when it fits, skipping when it costs), and "Change it",
  which opens the field again with his words. "I'll eat it" adds it to today's extras.
*/
import { useEffect, useRef, useState } from 'react'
import { Sheet } from './Sheet'
import { Art } from './Art'
import { catOf } from './food'
import { cap } from './meal'
import { readFood, type FailKind } from '../lib/readFood'
import { askNote, askReader, askVerdict, fromMemory, type AskAnswer } from './ask'
import { kindOf } from './retry'
import type { Ctx } from './score'
import { useVisibleArea } from '../lib/viewport'
import { FoodRow, MainButton, QuietLine, QuietLink, RowList, SecondButton, SheetHeader, TypingBar } from './kit'
import { blur, useOnline } from './kitHooks'

export function AskSheet({ ctx, onClose, onAnswer, onEat }: {
  ctx: Ctx; onClose: () => void
  /** An answer from the reader: remembered, so asking again is instant */
  onAnswer: (a: AskAnswer) => void
  onEat: (a: AskAnswer) => void
}) {
  const [words, setWords] = useState('')
  const [since, setSince] = useState<number | undefined>()
  const [failed, setFailed] = useState<FailKind | 'gone' | undefined>()
  const [got, setGot] = useState<AskAnswer | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const online = useOnline()
  const asking = useRef(0)
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])
  const waiting = since !== undefined
  const area = useVisibleArea(!got)

  // Ticks while waiting, for "Taking longer."
  useEffect(() => {
    if (!waiting) return
    const t = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(t)
  }, [waiting])

  async function ask() {
    const w = words.trim()
    if (!w || waiting) return
    setFailed(undefined)
    const known = fromMemory(ctx.j, w)
    if (known) { show(known); return }
    const n = ++asking.current
    setSince(Date.now()); setNow(Date.now())
    try {
      const a = await askReader(w, text => readFood({ text }))
      if (!alive.current || n !== asking.current) return
      onAnswer(a)
      show(a)
    } catch (e) {
      if (!alive.current || n !== asking.current) return
      setFailed(kindOf(e))
    } finally {
      if (alive.current && n === asking.current) setSince(undefined)
    }
  }
  function show(a: AskAnswer) { blur(); setGot(a) }

  if (got) {
    const v = askVerdict(ctx, got.kcal)
    const c = catOf(got.cat ?? 'other')
    const eat = () => onEat(got)
    const header = <SheetHeader icon={<Art name={c.icon} color={c.color} size={22} />} title={v.line} />
    const footer = (
      <>
        {/* When it fits, eating it is the easy choice. When it costs, skipping is. */}
        {v.cost < 0.1 ? (
          <>
            <MainButton onClick={eat}>I'll eat it</MainButton>
            <SecondButton onClick={onClose}>I'll skip it</SecondButton>
          </>
        ) : (
          <>
            <MainButton onClick={onClose}>I'll skip it</MainButton>
            <SecondButton onClick={eat}>I'll eat it</SecondButton>
          </>
        )}
        <QuietLink onClick={() => setGot(null)}>Change it</QuietLink>
      </>
    )
    return (
      <Sheet onClose={onClose} label="Can I eat this?" header={header} footer={footer}>
        <RowList>
          <FoodRow id="asked" name={cap(got.words)} status={{ kcal: got.kcal, own: got.own }}
            note={got.parts ? { text: got.parts.map(p => p.name).join(', '), tone: 'quiet' } : null}
            onOpen={() => setGot(null)} />
        </RowList>
        {v.cost >= 0.1 && got.lighter && <QuietLine>{got.lighter}</QuietLine>}
      </Sheet>
    )
  }

  const note = askNote({ online, now, since, failed })
  const canAgain = !!failed && failed !== 'offline' && failed !== 'too-long' && online
  const header = <SheetHeader title="Can I eat this?" number={waiting ? { busy: true } : null} line="Say what and how much." />
  const bar = (
    <TypingBar id="ask" kind={waiting ? 'busy' : 'add'} value={words} placeholder="Like 2 gulab jamuns" label="Can I eat this?"
      onChange={v => { setWords(v); if (failed) setFailed(undefined) }} onSubmit={() => void ask()}
      note={note ? <>{note}{canAgain && <> <button type="button" onClick={() => void ask()}>Try again</button></>}</> : undefined} />
  )
  return <Sheet onClose={onClose} label="Can I eat this?" header={header} footer={bar} area={area} grab={false}>{null}</Sheet>
}
