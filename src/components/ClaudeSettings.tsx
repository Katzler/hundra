import { useState } from 'react'
import { checkKey, DescribeError } from '../lib/describe'
import { cleanKey, useClaudeKey } from '../store/claudeKey'
import { useUI } from '../store/ui'

/** Nyckeln till Anthropic för "Beskriv måltiden" i Lägg till. */
export function ClaudeSettings() {
  const key = useClaudeKey((s) => s.key)
  const setKey = useClaudeKey((s) => s.setKey)
  const showToast = useUI((s) => s.showToast)
  const [draft, setDraft] = useState('')
  const [checking, setChecking] = useState(false)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const fail = (text: string) => setMessage({ text, error: true })

  const save = async () => {
    if (checking) return
    const value = cleanKey(draft)
    if (!value) {
      fail('Klistra in nyckeln i fältet först.')
      return
    }
    // Formatet kontrolleras inte här, det avgör Anthropic. Men det som kom in beskrivs om det inte fungerar.
    const shape = `Det du klistrade in börjar med ”${value.slice(0, 7)}” och är ${value.length} tecken långt. En nyckel börjar med sk-ant- och är ungefär 100 tecken lång.`
    if (value.length < 20) {
      fail(`Det är för kort för att vara en nyckel. ${shape}`)
      return
    }
    setChecking(true)
    setMessage(null)
    try {
      await checkKey(value)
      setKey(value)
      setDraft('')
      showToast('Nyckeln fungerar')
    } catch (error) {
      // En nyckel som inte går att prova just nu, t.ex. utan nät, sparas ändå.
      if (error instanceof DescribeError && error.badKey) {
        fail(`Anthropic känner inte igen nyckeln. ${shape}`)
      } else {
        setKey(value)
        setDraft('')
        const why = error instanceof DescribeError ? ` ${error.message}` : ''
        setMessage({ text: `Nyckeln är sparad, men den gick inte att prova just nu.${why}`, error: false })
      }
    } finally {
      setChecking(false)
    }
  }

  return (
    <>
      <h2 className="section-title">Beskriv måltiden</h2>
      <div className="group">
        {key ? (
          <>
            <div className="row">
              <span className="row-text">
                <span className="row-title">Påslaget</span>
                <span className="row-sub">Nyckel {key.slice(0, 7)}…{key.slice(-4)}</span>
              </span>
            </div>
            <button
              type="button"
              className="row nav-row"
              onClick={() => {
                if (confirm('Ta bort nyckeln? Beskriv måltiden försvinner från Lägg till.')) {
                  setKey('')
                  setMessage(null)
                }
              }}
            >
              <span className="row-title danger">Ta bort nyckeln</span>
            </button>
          </>
        ) : (
          <>
            <label className="field">
              <span className="field-label">Nyckel</span>
              <input
                type="text"
                value={draft}
                readOnly={checking}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="sk-ant-…"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
            </label>
            {/* Knappen är alltid tryckbar, så att ett tryck alltid ger ett svar. */}
            <button type="button" className="row nav-row" onClick={() => void save()}>
              {checking && <span className="spinner" aria-hidden />}
              <span className="row-title tint">{checking ? 'Provar nyckeln hos Anthropic …' : 'Spara nyckel'}</span>
            </button>
          </>
        )}
      </div>
      {message && (
        <p className={`hint-text claude-message ${message.error ? 'is-error' : ''}`} role={message.error ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}
      <p className="hint-text">
        {key
          ? 'Under Lägg till kan du skriva vad du åt med vanliga ord, så gör Claude om det till rader med poäng. '
          : 'Skriv vad du åt med vanliga ord, t.ex. middagen hos vänner, så gör Claude om det till rader med poäng. Det kräver en API-nyckel från console.anthropic.com, som är skild från ett Claude-abonnemang och betalas per fråga. '}
        Varje fråga kostar runt 50 öre. Bara texten du skriver och matlistan skickas till Anthropic. Nyckeln sparas bara på den här telefonen och
        följer inte med i backupen.
      </p>
    </>
  )
}
