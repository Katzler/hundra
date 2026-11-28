import { useState } from 'react'
import { checkKey, DescribeError } from '../lib/describe'
import { looksLikeKey, useClaudeKey } from '../store/claudeKey'
import { useUI } from '../store/ui'

/** Nyckeln till Anthropic för "Beskriv måltiden" i Lägg till. */
export function ClaudeSettings() {
  const key = useClaudeKey((s) => s.key)
  const setKey = useClaudeKey((s) => s.setKey)
  const showToast = useUI((s) => s.showToast)
  const [draft, setDraft] = useState('')
  const [checking, setChecking] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const save = async () => {
    if (checking) return
    // Mellanslag och radbrytningar följer lätt med när man klistrar in.
    const value = draft.replace(/\s+/g, '')
    if (!value) {
      setMessage('Klistra in nyckeln i fältet först.')
      return
    }
    if (!looksLikeKey(value)) {
      setMessage('Det ser inte ut som en nyckel. Den börjar med sk-ant- och finns under API Keys på console.anthropic.com.')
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
        setMessage('Anthropic känner inte igen nyckeln. Kontrollera att hela nyckeln kom med.')
      } else {
        setKey(value)
        setDraft('')
        const why = error instanceof DescribeError ? ` ${error.message}` : ''
        setMessage(`Nyckeln är sparad, men den gick inte att prova just nu.${why}`)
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
                <span className="row-sub">Nyckel sk-ant-…{key.slice(-4)}</span>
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
      {message && <p className="hint-text claude-message">{message}</p>}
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
