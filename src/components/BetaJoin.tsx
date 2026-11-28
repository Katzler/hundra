import { useState } from 'react'
import { checkKey, DescribeError } from '../lib/describe'
import { cleanKey, looksLikeInvite, readInvite, useClaudeKey } from '../store/claudeKey'
import { useUI } from '../store/ui'

/** Telefonen gör ibland långa streck av bindestreck. */
const dashes = (s: string) => s.replace(/[‐-―−]/g, '-')

/** Delar en text med delningsarket, eller kopierar den där det inte finns. */
export async function shareText(text: string): Promise<'shared' | 'copied' | 'failed'> {
  if (navigator.share) {
    try {
      await navigator.share({ text })
      return 'shared'
    } catch (error) {
      // Stängde man arket har man ångrat sig, och då ska inget hända.
      if (error instanceof DOMException && error.name === 'AbortError') return 'shared'
    }
  }
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}

/**
 * Sparar en inbjudningskod eller en egen nyckel efter att ha provat den hos Anthropic. En kod får
 * stå mitt i hela meddelandet den kom i.
 */
export function useSaveKey(onSaved?: () => void) {
  const setKey = useClaudeKey((s) => s.setKey)
  const showToast = useUI((s) => s.showToast)
  const [checking, setChecking] = useState(false)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const fail = (text: string) => setMessage({ text, error: true })

  const save = async (raw: string) => {
    if (checking) return
    const invite = looksLikeInvite(raw)
    const value = invite ? dashes(raw).trim() : cleanKey(raw)
    if (!value) {
      fail('Klistra in koden i fältet först.')
      return
    }
    const key = invite ? readInvite(value) : value
    if (!key) {
      fail('Koden är inte hel. Kopiera hela meddelandet med koden och klistra in det igen.')
      return
    }
    // Formatet på en egen nyckel kontrolleras inte här, det avgör Anthropic. Men det som kom in beskrivs om det inte fungerar.
    const shape = `Det du klistrade in börjar med ”${value.slice(0, 7)}” och är ${value.length} tecken långt. En nyckel börjar med sk-ant- och är ungefär 100 tecken lång.`
    if (!invite && value.length < 20) {
      fail(`Det är för kort för att vara en kod eller en nyckel. ${shape}`)
      return
    }
    setChecking(true)
    setMessage(null)
    try {
      await checkKey(key)
      setKey(value)
      showToast(invite ? 'Välkommen till betan' : 'Nyckeln fungerar')
      onSaved?.()
    } catch (error) {
      // En kod som inte går att prova just nu, t.ex. utan nät, sparas ändå.
      if (error instanceof DescribeError && error.badKey) {
        fail(invite ? 'Koden fungerar inte längre. Be om en ny inbjudan.' : `Anthropic känner inte igen nyckeln. ${shape}`)
      } else {
        setKey(value)
        const why = error instanceof DescribeError ? ` ${error.message}` : ''
        setMessage({ text: `Koden är sparad, men den gick inte att prova just nu.${why}`, error: false })
        onSaved?.()
      }
    } finally {
      setChecking(false)
    }
  }

  return { save, checking, message, setMessage }
}

const APPLICATION = 'Hej! Jag vill vara med i betan av Beskriv måltiden i Hundra.'

/** Ansök om att vara med i betan, eller klistra in koden man fått. */
export function BetaJoin({ onJoined }: { onJoined?: () => void }) {
  const showToast = useUI((s) => s.showToast)
  const [draft, setDraft] = useState('')
  const { save, checking, message } = useSaveKey(() => {
    setDraft('')
    onJoined?.()
  })

  const apply = async () => {
    const how = await shareText(APPLICATION)
    if (how === 'copied') showToast('Ansökan kopierad, skicka den till den som gav dig appen')
    if (how === 'failed') showToast('Det gick inte att dela ansökan')
  }

  return (
    <>
      <p className="hint-text beta-intro">
        <span className="beta-badge">Beta</span> Skriv vad du åt med vanliga ord, så räknar Claude ut poängen. Ansök om att vara med, så får du en kod när du
        är godkänd.
      </p>
      <div className="group">
        <button type="button" className="row nav-row" onClick={() => void apply()}>
          <span className="row-title tint">Ansök om att vara med</span>
        </button>
      </div>
      <div className="group">
        <label className="field">
          <span className="field-label">Kod</span>
          <input
            type="text"
            value={draft}
            readOnly={checking}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Klistra in koden"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        {/* Knappen är alltid tryckbar, så att ett tryck alltid ger ett svar. */}
        <button type="button" className="row nav-row" onClick={() => void save(draft)}>
          {checking && <span className="spinner" aria-hidden />}
          <span className="row-title tint">{checking ? 'Provar koden …' : 'Aktivera'}</span>
        </button>
      </div>
      {message && (
        <p className={`hint-text claude-message ${message.error ? 'is-error' : ''}`} role={message.error ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}
      <p className="hint-text">
        Har du en egen API-nyckel från console.anthropic.com går den också att klistra in här. Bara texten du skriver och matlistan skickas till
        Anthropic.
      </p>
    </>
  )
}
