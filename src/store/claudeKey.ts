import { create } from 'zustand'

/**
 * API-nyckeln till Anthropic för "Beskriv måltiden". Den sparas under en egen nyckel, skild från
 * `hundra-v1`, så att den aldrig följer med i backupen eller i en import.
 *
 * Nyckeln är antingen ens egen eller kommer från en inbjudan till betan. En inbjudan är ägarens
 * nyckel i förklädnad, så att den inte syns som en nyckel i ett sms. Den som är med i betan ser
 * aldrig själva nyckeln i appen.
 */
const KEY = 'hundra-claude-nyckel'

/** Inbjudningskoder börjar alltid så här, så att de går att hitta i ett helt meddelande. */
const INVITE_PREFIX = 'hundra-beta-'
const INVITE_RE = /hundra-beta-([A-Za-z0-9_-]{24,})/
const PAD = 'Hundra räknar hela dagen som hundra poäng.'
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

/** En kort kontrollsumma, så att en kod som bara kopierats till hälften känns igen. */
function check(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0
  return B64[h & 63] + B64[(h >>> 6) & 63] + B64[(h >>> 12) & 63]
}

const padAt = (i: number) => PAD.charCodeAt(i % PAD.length) & 63

/** Gör en inbjudningskod av en nyckel. Nyckeln består bara av tecknen i `B64`. */
export function makeInvite(key: string): string {
  let body = ''
  for (let i = 0; i < key.length; i++) {
    const n = B64.indexOf(key[i])
    if (n < 0) throw new Error('Nyckeln har tecken som inte går att bjuda in med.')
    body += B64[n ^ padAt(i)]
  }
  return INVITE_PREFIX + body + check(key)
}

/** Nyckeln i en inbjudningskod, eller null. Koden får stå mitt i ett längre meddelande. */
export function readInvite(text: string): string | null {
  const match = text.match(INVITE_RE)
  if (!match) return null
  const body = match[1].slice(0, -3)
  let key = ''
  for (let i = 0; i < body.length; i++) key += B64[B64.indexOf(body[i]) ^ padAt(i)]
  return check(key) === match[1].slice(-3) ? key : null
}

/** Ser texten ut att innehålla en inbjudan, hel eller trasig? */
export const looksLikeInvite = (text: string) => text.includes(INVITE_PREFIX)

type Stored = { key: string; beta: boolean }

function parse(raw: string): Stored {
  const invited = readInvite(raw)
  return invited ? { key: invited, beta: true } : { key: raw, beta: false }
}

function read(): Stored {
  try {
    return parse(localStorage.getItem(KEY) ?? '')
  } catch {
    return { key: '', beta: false }
  }
}

type ClaudeKey = Stored & {
  /** En egen nyckel eller en inbjudningskod. Tomt tar bort nyckeln. */
  setKey: (value: string) => void
}

export const useClaudeKey = create<ClaudeKey>()((set) => ({
  ...read(),
  setKey: (value) => {
    const trimmed = value.trim()
    const invited = readInvite(trimmed)
    // Från en inbjudan sparas bara koden, aldrig nyckeln i klartext.
    const stored = invited ? (trimmed.match(INVITE_RE)?.[0] ?? '') : trimmed
    try {
      if (stored) localStorage.setItem(KEY, stored)
      else localStorage.removeItem(KEY)
    } catch {
      // Går det inte att spara gäller nyckeln tills appen stängs.
    }
    set(invited ? { key: invited, beta: true } : { key: trimmed, beta: false })
  },
}))

/**
 * Nyckeln som den klistrades in, utan det som brukar följa med: mellanslag, radbrytningar, osynliga
 * tecken och långa streck som telefonen gjort av bindestreck. Bara synliga ASCII-tecken får plats i
 * ett anrop.
 */
export const cleanKey = (raw: string) => raw.replace(/[‐-―−]/g, '-').replace(/[^\x21-\x7e]/g, '')
