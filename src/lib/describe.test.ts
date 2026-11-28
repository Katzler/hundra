import { describe, expect, it } from 'vitest'
import { FOODS, type Food } from '../data/foods'
import { checkKey, DESCRIBE_MODEL, DESCRIBED_ID, DescribeError, describeMeal, toItems } from './describe'

const pommes = FOODS.find((f) => f.id === 'pommes')!
const egen: Food = { id: 'egen-1', name: 'Mammas gröt', emoji: '🥣', unit: '1 tallrik', kcal: 310, category: 'egna', custom: true }

const row = (r: Partial<Record<string, unknown>>) => ({ id: '', qty: 1, name: '', unit: '', kcal: 0, protein: 0, fat: 0, carbs: 0, emoji: '🍽️', ...r })

/** Ett svar i samma form som Messages API:t, med JSON-texten från strukturerad utdata. */
function apiReply(output: unknown, extra: Record<string, unknown> = {}) {
  return {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: DESCRIBE_MODEL,
    content: [
      { type: 'thinking', thinking: '', signature: 'x' },
      { type: 'text', text: JSON.stringify(output) },
    ],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 10 },
    ...extra,
  }
}

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; headers: Headers; body: Record<string, unknown> }[] = []
  const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body ?? '{}')) })
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  }) as typeof globalThis.fetch
  return { fetch, calls }
}

describe('toItems', () => {
  it('använder appens egna kcal och näring för varor ur listan', () => {
    const { items } = toItems({ items: [row({ id: 'pommes', qty: 1, kcal: 999, name: 'fel' })], note: '' }, FOODS)
    expect(items).toEqual([
      { foodId: 'pommes', name: pommes.name, emoji: pommes.emoji, unit: pommes.unit, kcalPerUnit: pommes.kcal, macrosPerUnit: pommes.macros, qty: 1 },
    ])
  })

  it('gör en egen rad av det som inte finns i listan', () => {
    const { items, note } = toItems(
      { items: [row({ name: 'gräddsås', unit: '1 dl', kcal: 180.4, protein: 1.04, fat: 17.96, carbs: 4, emoji: '🍲', qty: 1 })], note: 'Antog 1 dl sås.' },
      FOODS,
    )
    expect(items).toEqual([{ foodId: DESCRIBED_ID, name: 'Gräddsås', emoji: '🍲', unit: '1 dl', kcalPerUnit: 180, macrosPerUnit: [1, 18, 4], qty: 1 }])
    expect(note).toBe('Antog 1 dl sås.')
  })

  it('hittar egna varor', () => {
    const { items } = toItems({ items: [row({ id: 'egen-1', qty: 2 })], note: '' }, [egen, ...FOODS])
    expect(items[0]).toMatchObject({ foodId: 'egen-1', name: 'Mammas gröt', kcalPerUnit: 310, qty: 2 })
    expect(items[0]).not.toHaveProperty('macrosPerUnit')
  })

  it('avrundar antalet till halvor, och kvartar under 1', () => {
    const qty = (q: number) => toItems({ items: [row({ id: 'pommes', qty: q })], note: '' }, FOODS).items[0]?.qty
    expect(qty(1.3)).toBe(1.5)
    expect(qty(2.2)).toBe(2)
    expect(qty(0.3)).toBe(0.25)
    expect(qty(0.05)).toBeUndefined()
    expect(qty(400)).toBe(50)
  })

  it('hoppar över det som ser trasigt ut', () => {
    const { items } = toItems(
      {
        items: [
          row({ id: 'finns-inte', name: '', kcal: 100 }),
          row({ name: 'Något', kcal: -5 }),
          row({ name: 'Något', kcal: Number.NaN }),
          row({ id: 'pommes', qty: 0 }),
          'skräp',
          row({ name: 'Sallad', kcal: 40, emoji: '💣', protein: -1 }),
        ],
        note: 42,
      },
      FOODS,
    )
    expect(items).toEqual([{ foodId: DESCRIBED_ID, name: 'Sallad', emoji: '🍽️', unit: '1 portion', kcalPerUnit: 40, qty: 1 }])
    expect(toItems(null, FOODS)).toEqual({ items: [], note: '' })
  })
})

describe('describeMeal', () => {
  const output = {
    items: [row({ id: 'kaldolmar', qty: 1 }), row({ id: 'pommes', qty: 1 }), row({ name: 'Gräddsås', unit: '1 dl', kcal: 180, protein: 1, fat: 18, carbs: 4 })],
    note: 'Antog en vanlig tallrik.',
  }

  it('frågar Claude med texten och matlistan och ger tillbaka rader', async () => {
    const { fetch, calls } = fakeFetch(200, apiReply(output))
    const result = await describeMeal('  vinbladsdolmar med gräddsås och pommes ', 'sk-ant-test', [egen], { fetch })
    expect(result.items.map((i) => i.foodId)).toEqual(['kaldolmar', 'pommes', DESCRIBED_ID])
    expect(result.note).toBe('Antog en vanlig tallrik.')

    const [call] = calls
    expect(call.url).toBe('https://api.anthropic.com/v1/messages')
    expect(call.headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01')
    expect(call.headers.get('authorization')).toBe('Bearer sk-ant-test')
    expect(call.headers.get('anthropic-dangerous-direct-browser-access')).toBe('true')
    expect(call.body.model).toBe(DESCRIBE_MODEL)
    expect(call.body.messages).toEqual([{ role: 'user', content: 'vinbladsdolmar med gräddsås och pommes' }])
    const system = call.body.system as { text: string; cache_control?: unknown }[]
    expect(system[0].text).toContain('kaldolmar | Kåldolmar | 4 st | 350')
    expect(system[0].cache_control).toEqual({ type: 'ephemeral' })
    // Egna varor ligger efter cachen, så att grundlistan kan återanvändas.
    expect(system[1].text).toContain('egen-1 | Mammas gröt | 1 tallrik | 310')
    expect(system[1]).not.toHaveProperty('cache_control')
  })

  it('säger till när nyckeln inte fungerar', async () => {
    const { fetch } = fakeFetch(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })
    const error = await describeMeal('pommes', 'sk-ant-fel', [], { fetch }).catch((e) => e)
    expect(error).toBeInstanceOf(DescribeError)
    expect(error.badKey).toBe(true)
    expect(error.message).toContain('Nyckeln fungerar inte')
  })

  it('säger till när Claude avböjer', async () => {
    const { fetch } = fakeFetch(200, apiReply({ items: [], note: '' }, { stop_reason: 'refusal', content: [] }))
    const error = await describeMeal('pommes', 'sk-ant-test', [], { fetch }).catch((e) => e)
    expect(error).toBeInstanceOf(DescribeError)
    expect(error.badKey).toBe(false)
  })

  it('kastar null när anropet avbryts', async () => {
    const ctrl = new AbortController()
    const fetch = ((_url: unknown, init?: RequestInit) =>
      new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))) as typeof globalThis.fetch
    const pending = describeMeal('pommes', 'sk-ant-test', [], { fetch, signal: ctrl.signal }).catch((e) => e)
    setTimeout(() => ctrl.abort(), 10)
    expect(await pending).toBeNull()
  })

  it('ger upp efter en stund när Anthropic aldrig svarar', async () => {
    const fetch = ((_url: unknown, init?: RequestInit) =>
      new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))) as typeof globalThis.fetch
    const error = await checkKey('sk-ant-test', { fetch, timeout: 50 }).catch((e) => e)
    expect(error).toBeInstanceOf(DescribeError)
    expect(error.badKey).toBe(false)
    expect(error.message).toContain('svarade inte i tid')
  })

  it('godkänner en nyckel som Anthropic känner igen', async () => {
    const { fetch, calls } = fakeFetch(200, { id: DESCRIBE_MODEL, type: 'model', display_name: 'Claude', created_at: '2026-01-01T00:00:00Z' })
    await expect(checkKey('sk-ant-test', { fetch })).resolves.toBeUndefined()
    expect(calls[0].url).toBe(`https://api.anthropic.com/v1/models/${DESCRIBE_MODEL}`)
  })
})
