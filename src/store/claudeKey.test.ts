import { describe, expect, it } from 'vitest'
import { cleanKey, makeInvite, readInvite, useClaudeKey } from './claudeKey'

describe('cleanKey', () => {
  it('tar bort det som följer med när man klistrar in', () => {
    expect(cleanKey(' sk-ant-api03-abc\n')).toBe('sk-ant-api03-abc')
    expect(cleanKey('sk-ant-api03-a​b c')).toBe('sk-ant-api03-abc')
  })

  it('gör långa streck till bindestreck', () => {
    expect(cleanKey('sk–ant—api03−abc')).toBe('sk-ant-api03-abc')
  })

  it('lämnar en vanlig nyckel orörd', () => {
    const key = 'sk-ant-api03-Ab_9-' + 'x'.repeat(80)
    expect(cleanKey(key)).toBe(key)
  })
})

describe('inbjudningskoder', () => {
  const key = 'sk-ant-api03-Ab_9-' + 'xY7'.repeat(30)

  it('ger tillbaka samma nyckel', () => {
    const code = makeInvite(key)
    expect(code.startsWith('hundra-beta-')).toBe(true)
    expect(code).not.toContain('sk-ant')
    expect(readInvite(code)).toBe(key)
  })

  it('hittar koden mitt i ett helt meddelande', () => {
    expect(readInvite(`Nu är du med i betan! Klistra in det här.\n\n${makeInvite(key)}`)).toBe(key)
  })

  it('känner igen en kod som bara kopierats till hälften', () => {
    const code = makeInvite(key)
    expect(readInvite(code.slice(0, -10))).toBeNull()
    expect(readInvite('hundra-beta-')).toBeNull()
    expect(readInvite(key)).toBeNull()
  })

  it('sparar koden, aldrig nyckeln, och läser den som betan', () => {
    useClaudeKey.getState().setKey(`Välkommen!\n\n${makeInvite(key)}`)
    expect(useClaudeKey.getState()).toMatchObject({ key, beta: true })
    expect(localStorage.getItem('hundra-claude-nyckel')).toBe(makeInvite(key))
    useClaudeKey.getState().setKey(key)
    expect(useClaudeKey.getState()).toMatchObject({ key, beta: false })
    useClaudeKey.getState().setKey('')
    expect(localStorage.getItem('hundra-claude-nyckel')).toBeNull()
  })
})
