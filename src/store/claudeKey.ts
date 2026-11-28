import { create } from 'zustand'

/**
 * API-nyckeln till Anthropic för "Beskriv måltiden". Den sparas under en egen nyckel, skild från
 * `hundra-v1`, så att den aldrig följer med i backupen eller i en import.
 */
const KEY = 'hundra-claude-nyckel'

function read(): string {
  try {
    return localStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

type ClaudeKey = { key: string; setKey: (key: string) => void }

export const useClaudeKey = create<ClaudeKey>()((set) => ({
  key: read(),
  setKey: (key) => {
    const trimmed = key.trim()
    try {
      if (trimmed) localStorage.setItem(KEY, trimmed)
      else localStorage.removeItem(KEY)
    } catch {
      // Går det inte att spara gäller nyckeln tills appen stängs.
    }
    set({ key: trimmed })
  },
}))

/**
 * Nyckeln som den klistrades in, utan det som brukar följa med: mellanslag, radbrytningar, osynliga
 * tecken och långa streck som telefonen gjort av bindestreck. Bara synliga ASCII-tecken får plats i
 * ett anrop.
 */
export const cleanKey = (raw: string) => raw.replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[^\x21-\x7e]/g, '')
