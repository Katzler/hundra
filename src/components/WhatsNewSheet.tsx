import { useState } from 'react'
import { formatGlasses, formatLiters, waterTarget } from '../lib/calc'
import { useStore } from '../store/useStore'
import { useUI } from '../store/ui'
import { DropIcon, PlusIcon } from './icons'
import { Sheet } from './Sheet'

type Props = { open: boolean; onClose: () => void }

/** Poängringen med vattnets blå ring innerst, som på Idag. */
function WaterRingIcon() {
  return (
    <svg width="34" height="34" viewBox="0 0 30 30" fill="none" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
      <circle cx="15" cy="15" r="12.5" className="news-ring points" strokeDasharray="56 100" transform="rotate(-90 15 15)" />
      <circle cx="15" cy="15" r="7" className="news-ring water" strokeDasharray="30 100" transform="rotate(-90 15 15)" />
    </svg>
  )
}

/** Ark som presenterar nyheterna efter en uppdatering, i stil med "Nytt i" i Apples egna appar. */
export function WhatsNewSheet({ open, onClose }: Props) {
  const profile = useStore((s) => s.profile)
  const showWater = useStore((s) => s.showWater)
  const setShowWater = useStore((s) => s.setShowWater)
  const targetMl = profile ? waterTarget(profile) : null
  // Valet erbjuds bara den som har vattnet avstängt. Läses en gång, så att knapparna inte byts medan arket glider ner.
  const [offerWater] = useState(() => !showWater)

  const turnOnWater = () => {
    setShowWater(true)
    onClose()
    useUI.getState().showToast('Vattnet visas nu i ringen')
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title=""
      label="Nytt i Hundra"
      compact
      footer={
        <div className="news-footer">
          {offerWater ? (
            <>
              <button type="button" className="primary-btn" onClick={turnOnWater}>
                Slå på vatten
              </button>
              <button type="button" className="link-btn news-link" onClick={onClose}>
                Inte nu
              </button>
            </>
          ) : (
            <button type="button" className="primary-btn" onClick={onClose}>
              Fortsätt
            </button>
          )}
        </div>
      }
    >
      <h1 className="news-title">
        Nytt i <span className="news-brand">Hundra</span>
      </h1>
      <ul className="news-list">
        <li className="news-item" style={{ animationDelay: '0.12s' }}>
          <span className="news-icon news-icon-ring">
            <WaterRingIcon />
          </span>
          <span className="news-text">
            <span className="news-item-title">Vatten i ringen</span>
            <span className="news-item-sub">
              En blå ring innerst i stora ringen visar hur mycket du har druckit i dag. Poängen räknas som vanligt.{' '}
              {offerWater ? 'Slå på den här nedan, eller senare i Profil.' : 'Inställningen finns i Profil.'}
            </span>
          </span>
        </li>
        <li className="news-item" style={{ animationDelay: '0.22s' }}>
          <span className="news-icon news-icon-water">
            <PlusIcon size={26} />
          </span>
          <span className="news-text">
            <span className="news-item-title">Ett tryck per glas</span>
            <span className="news-item-sub">
              Tryck på + under ringen för varje glas du dricker. Ett glas är 2,5 dl, och − tar bort ett om du tryckte fel.
            </span>
          </span>
        </li>
        <li className="news-item" style={{ animationDelay: '0.32s' }}>
          <span className="news-icon news-icon-ring news-icon-drop">
            <DropIcon size={26} />
          </span>
          <span className="news-text">
            <span className="news-item-title">Ett mål räknat på dig</span>
            <span className="news-item-sub">
              Räknat på din vikt och hur aktiv du är
              {targetMl !== null && ` blir det ${formatGlasses(targetMl)} glas om dagen (${formatLiters(targetMl)})`}. Det är vattnet du
              behöver utöver maten, kaffet och annan dryck.
            </span>
          </span>
        </li>
      </ul>
    </Sheet>
  )
}
