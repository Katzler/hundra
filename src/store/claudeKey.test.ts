import { describe, expect, it } from 'vitest'
import { cleanKey } from './claudeKey'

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
