import { useEffect, useRef, useState } from 'react'
import { formatPoints, toPoints } from '../lib/calc'
import type { DateKey } from '../lib/dates'
import { DescribeError, describeMeal } from '../lib/describe'
import { useClaudeKey } from '../store/claudeKey'
import { useUI } from '../store/ui'
import { useStore, type MealItem } from '../store/useStore'
import { FoodIcon } from './FoodIcon'
import { Stepper } from './Stepper'

type Props = {
  date: DateKey
  budget: number
  /** Texten från sökfältet. Med `auto` frågar vyn Claude direkt. */
  initial: string
  auto: boolean
  /** " · i går" när man loggar på en annan dag. */
  dayNote: string
  onAdded: () => void
}

type Phase =
  | { kind: 'input'; error?: string }
  | { kind: 'loading' }
  | { kind: 'result'; items: MealItem[]; note: string }

/**
 * Beskriv måltiden med vanliga ord, så gör Claude om den till rader. Man ser förslaget med poäng,
 * ändrar antalen om något inte stämmer och lägger till alltihop på en gång.
 */
export function DescribeMeal({ date, budget, initial, auto, dayNote, onAdded }: Props) {
  const apiKey = useClaudeKey((s) => s.key)
  const beta = useClaudeKey((s) => s.beta)
  const logItems = useStore((s) => s.logItems)
  const setDayEntries = useStore((s) => s.setDayEntries)
  const showToast = useUI((s) => s.showToast)
  const [text, setText] = useState(initial)
  const [phase, setPhase] = useState<Phase>(auto && initial.trim() ? { kind: 'loading' } : { kind: 'input' })
  const ctrl = useRef<AbortController | null>(null)

  const run = async (description: string) => {
    if (!description.trim()) return
    ctrl.current?.abort()
    const c = new AbortController()
    ctrl.current = c
    setPhase({ kind: 'loading' })
    try {
      const result = await describeMeal(description, apiKey, useStore.getState().customFoods, { signal: c.signal })
      if (c.signal.aborted) return
      setPhase(
        result.items.length
          ? { kind: 'result', ...result }
          : { kind: 'input', error: result.note || 'Hittade ingen mat i beskrivningen. Försök skriva den på ett annat sätt.' },
      )
    } catch (error) {
      if (c.signal.aborted || error === null) return
      const message =
        error instanceof DescribeError
          ? error.badKey && beta
            ? 'Inbjudan fungerar inte längre. Be om en ny kod och klistra in den under Profil.'
            : error.message
          : 'Något gick fel. Försök igen.'
      setPhase({ kind: 'input', error: message })
    }
  }

  useEffect(() => {
    if (auto && initial.trim()) void run(initial)
    return () => ctrl.current?.abort()
    // Bara när vyn öppnas.
  }, [])

  if (phase.kind === 'loading') {
    return (
      <div className="card scan-looking" role="status">
        <span className="spinner" aria-hidden />
        <span>Claude uppskattar …</span>
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            ctrl.current?.abort()
            setPhase({ kind: 'input' })
          }}
        >
          Avbryt
        </button>
      </div>
    )
  }

  if (phase.kind === 'result') {
    const { items, note } = phase
    const total = items.reduce((sum, i) => sum + i.kcalPerUnit * i.qty, 0)
    const setQty = (index: number, qty: number) =>
      setPhase({ kind: 'result', note, items: qty <= 0 ? items.filter((_, i) => i !== index) : items.map((it, i) => (i === index ? { ...it, qty } : it)) })
    return (
      <div className="form describe">
        {note && <p className="scan-note describe-note">{note}</p>}
        {items.length > 0 ? (
          <div className="group">
            {items.map((item, i) => (
              <div key={`${item.foodId}-${item.name}-${i}`} className="row food-row is-added">
                <div className="row-main">
                  <span className="emoji" aria-hidden>
                    <FoodIcon id={item.foodId} emoji={item.emoji} />
                  </span>
                  <span className="row-text">
                    <span className="row-title">
                      <span className="row-name">{item.name}</span>
                    </span>
                    <span className="row-sub">{item.unit}</span>
                  </span>
                  <span className="row-points">{formatPoints(toPoints(item.kcalPerUnit * item.qty, budget))} p</span>
                </div>
                <Stepper value={item.qty} onChange={(q) => setQty(i, q)} label={item.name} />
              </div>
            ))}
          </div>
        ) : (
          <p className="empty-text">Alla rader är borttagna.</p>
        )}
        <button
          type="button"
          className="primary-btn"
          disabled={items.length === 0}
          onClick={() => {
            const before = useStore.getState().entries.filter((e) => e.date === date)
            logItems(items, date)
            showToast(`Måltiden tillagd${dayNote}`, { label: 'Ångra', run: () => setDayEntries(date, before) })
            onAdded()
          }}
        >
          Lägg till · {formatPoints(toPoints(total, budget))} p
        </button>
        <div className="mode-links">
          <button type="button" className="link-btn" onClick={() => setPhase({ kind: 'input' })}>
            Ändra beskrivningen
          </button>
        </div>
        <p className="hint-text describe-hint">Uppskattat av Claude. Ändra antalen om något inte stämmer – ett tryck på siffran ger halva portioner.</p>
      </div>
    )
  }

  return (
    <form
      className="form describe"
      onSubmit={(e) => {
        e.preventDefault()
        void run(text)
      }}
    >
      {phase.error && (
        <p className="scan-note describe-error" role="alert">
          {phase.error}
        </p>
      )}
      <div className="group">
        <textarea
          className="describe-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="t.ex. vinbladsdolmar med mjukost, gräddsås, pommes och stekt sparris"
          aria-label="Vad åt du?"
          rows={4}
          maxLength={1000}
          autoFocus={!initial}
        />
      </div>
      <button type="submit" className="primary-btn" disabled={!text.trim() || !apiKey}>
        Uppskatta
      </button>
      <p className="hint-text describe-hint">
        {apiKey
          ? 'Skriv som du skulle berätta det, gärna med ungefär hur mycket. Texten skickas till Anthropic tillsammans med matlistan, inget annat.'
          : 'Lägg in en nyckel från Anthropic under Profil först.'}
      </p>
    </form>
  )
}
