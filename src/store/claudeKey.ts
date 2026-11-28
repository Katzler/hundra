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

/** En nyckel från console.anthropic.com börjar så här. */
export const looksLikeKey = (key: string) => /^sk-ant-[\w-]{20,}$/.test(key.trim())
