import { makeInvite, useClaudeKey } from '../store/claudeKey'
import { useUI } from '../store/ui'
import { BetaJoin, shareText } from './BetaJoin'

/** "Beskriv måltiden" i Profil: egen nyckel, med i betan eller ansök om att vara med. */
export function ClaudeSettings() {
  const key = useClaudeKey((s) => s.key)
  const beta = useClaudeKey((s) => s.beta)
  const setKey = useClaudeKey((s) => s.setKey)
  const showToast = useUI((s) => s.showToast)

  // Den som har en egen nyckel kan bjuda in andra. Koden skickas sist, så att hela meddelandet kan klistras in.
  const invite = async () => {
    let code: string
    try {
      code = makeInvite(key)
    } catch {
      showToast('Nyckeln går inte att bjuda in med')
      return
    }
    const how = await shareText(
      `Nu är du med i betan av Beskriv måltiden i Hundra! Kopiera hela det här meddelandet, öppna Hundra och klistra in det när du trycker på Beskriv.\n\n${code}`,
    )
    if (how === 'copied') showToast('Inbjudan kopierad')
    if (how === 'failed') showToast('Det gick inte att dela inbjudan')
  }

  if (!key) {
    return (
      <>
        <h2 className="section-title">Beskriv måltiden</h2>
        <BetaJoin />
      </>
    )
  }

  return (
    <>
      <h2 className="section-title">Beskriv måltiden</h2>
      <div className="group">
        <div className="row">
          <span className="row-text">
            <span className="row-title">{beta ? 'Med i betan' : 'Påslaget'}</span>
            <span className="row-sub">{beta ? 'Du är inbjuden' : `Nyckel ${key.slice(0, 7)}…${key.slice(-4)}`}</span>
          </span>
        </div>
        {!beta && (
          <button type="button" className="row nav-row" onClick={() => void invite()}>
            <span className="row-title tint">Bjud in till betan</span>
          </button>
        )}
        <button
          type="button"
          className="row nav-row"
          onClick={() => {
            if (confirm(beta ? 'Lämna betan? Du behöver en ny kod för att komma tillbaka.' : 'Ta bort nyckeln från den här telefonen? De du bjudit in påverkas inte. Vill du stänga av dem tar du bort nyckeln på console.anthropic.com.'))
              setKey('')
          }}
        >
          <span className="row-title danger">{beta ? 'Lämna betan' : 'Ta bort nyckeln'}</span>
        </button>
      </div>
      <p className="hint-text">
        Under Lägg till kan du skriva vad du åt med vanliga ord, så gör Claude om det till rader med poäng. Bara texten du skriver och matlistan skickas
        till Anthropic.{' '}
        {beta
          ? 'Koden sparas bara på den här telefonen och följer inte med i backupen.'
          : 'Varje fråga kostar runt 50 öre. Den du bjuder in använder din nyckel, och kan ta fram den ur koden, så bjud bara in folk du litar på. Byter du nyckel slutar alla inbjudningar att fungera. Nyckeln sparas bara på den här telefonen och följer inte med i backupen.'}
      </p>
    </>
  )
}
