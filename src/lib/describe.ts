import type { BetaMessage } from '@anthropic-ai/sdk/resources/beta/messages/messages'
import { FOOD_EMOJIS, FOODS, type Food } from '../data/foods'
import type { MealItem } from '../store/useStore'
import { roundMacros, type Macros } from './calc'

/**
 * "Beskriv måltiden": en beskrivning med vanliga ord blir rader ur matlistan, med hjälp av Claude.
 * Telefonen frågar Anthropic direkt med användarens egen nyckel. Bara texten och matlistan skickas.
 */

export const DESCRIBE_MODEL = 'claude-opus-5-5'

/** Id för rader som inte finns i matlistan. De visas med Claudes emoji. */
export const DESCRIBED_ID = 'beskriven'

export type Described = { items: MealItem[]; note: string }

/** Felet har en text som kan visas som den är. `badKey` betyder att nyckeln inte fungerar. */
export class DescribeError extends Error {
  constructor(
    message: string,
    readonly badKey = false,
  ) {
    super(message)
  }
}

const INSTRUCTIONS = `Du hjälper någon att logga det den har ätit i Hundra, en svensk app där man loggar mat utan att väga. Du får en beskrivning med vanliga ord och gör om den till rader.

- Använd i första hand varor ur matlistan nedan. Ange varans id och antal i varans enhet, alltså enheten som står i listan (t.ex. "1 portion", "5 st" eller "1 dl"). Antalet får vara ett decimaltal, avrundat till närmaste 0,5, eller 0,25 när det är mindre än 1.
- Finns en färdig rätt i listan som stämmer, använd den hellre än att dela upp den i delar.
- Finns inget i listan som passar, lämna id tomt och ange själv namn, enhet, kcal per enhet och protein, fett och kolhydrater i gram per enhet. Välj en emoji som passar. För rader ur listan spelar de fälten ingen roll; ange 0 och den första emojin.
- Uppskatta vanliga portioner för en vuxen när inget annat sägs, och ta hänsyn till ord som "stor", "lite" eller "två tallrikar". Räkna med det som lätt glöms bort: smör eller olja vid stekning, sås, dressing och ost.
- Ta inte med sådant som saknar energi, som vatten eller svart kaffe.
- Skriv i note en kort mening på svenska om det viktigaste du antog, t.ex. hur stor portionen var. Inga råd och inga omdömen om maten.
- Handlar beskrivningen inte om mat eller dryck, returnera inga rader och förklara kort i note.

Matlistan, en vara per rad: id | namn | enhet | kcal per enhet`

const catalog = (foods: Food[]) => foods.map((f) => `${f.id} | ${f.name} | ${f.unit} | ${Math.round(f.kcal)}`).join('\n')

// Grundlistan ändras inte mellan anropen och cachas därför hos Anthropic i några minuter.
// Texten byggs första gången den behövs.
let system: string | undefined
const systemText = () => (system ??= `${INSTRUCTIONS}\n\n${catalog(FOODS)}`)

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Varans id ur matlistan, eller tom sträng om den inte finns där.' },
          qty: { type: 'number', description: 'Antal i varans enhet.' },
          name: { type: 'string' },
          unit: { type: 'string' },
          kcal: { type: 'number', description: 'Kcal per enhet. Bara för rader utan id.' },
          protein: { type: 'number' },
          fat: { type: 'number' },
          carbs: { type: 'number' },
          emoji: { type: 'string', enum: [...FOOD_EMOJIS] },
        },
        required: ['id', 'qty', 'name', 'unit', 'kcal', 'protein', 'fat', 'carbs', 'emoji'],
        additionalProperties: false,
      },
    },
    note: { type: 'string' },
  },
  required: ['items', 'note'],
  additionalProperties: false,
} as const

type RawItem = { id?: unknown; qty?: unknown; name?: unknown; unit?: unknown; kcal?: unknown; protein?: unknown; fat?: unknown; carbs?: unknown; emoji?: unknown }

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN)
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** Antal i steg om 0,5, eller 0,25 under 1, som i resten av appen. */
function roundQty(q: number): number {
  const step = q < 1 ? 0.25 : 0.5
  return Math.min(50, Math.round(q / step) * step)
}

/**
 * Gör om Claudes svar till rader. Varor ur listan får appens egna kcal och näring, så att de räknas
 * precis som när man lägger till dem själv. Det som ser trasigt ut hoppas över.
 */
export function toItems(raw: unknown, foods: Food[]): Described {
  const obj = raw && typeof raw === 'object' ? (raw as { items?: unknown; note?: unknown }) : {}
  const byId = new Map(foods.map((f) => [f.id, f]))
  const items: MealItem[] = []
  for (const r of Array.isArray(obj.items) ? (obj.items as RawItem[]) : []) {
    if (!r || typeof r !== 'object') continue
    const qty = roundQty(num(r.qty))
    if (!(qty > 0)) continue
    const food = byId.get(text(r.id, 80))
    if (food) {
      items.push({
        foodId: food.id,
        name: food.name,
        emoji: food.emoji,
        unit: food.unit,
        kcalPerUnit: food.kcal,
        ...(food.macros ? { macrosPerUnit: food.macros } : {}),
        qty,
      })
      continue
    }
    const name = text(r.name, 60)
    const kcal = Math.round(num(r.kcal))
    if (!name || !(kcal >= 0 && kcal <= 3000)) continue
    const grams = [num(r.protein), num(r.fat), num(r.carbs)]
    const emoji = typeof r.emoji === 'string' && (FOOD_EMOJIS as readonly string[]).includes(r.emoji) ? r.emoji : '🍽️'
    items.push({
      foodId: DESCRIBED_ID,
      name: name[0].toUpperCase() + name.slice(1),
      emoji,
      unit: text(r.unit, 30) || '1 portion',
      kcalPerUnit: kcal,
      ...(grams.every((g) => g >= 0 && g < 500) ? { macrosPerUnit: roundMacros(grams as Macros) } : {}),
      qty,
    })
  }
  return { items, note: text(obj.note, 300) }
}

type Options = {
  signal?: AbortSignal
  fetch?: typeof fetch
  /** Längsta väntan på svar från Anthropic, i millisekunder. */
  timeout?: number
  /** Längsta väntan på att SDK:n laddas, i millisekunder. */
  loadTimeout?: number
}

const LOAD_TIMEOUT = 15_000

/**
 * SDK:n laddas först när den behövs, så att den inte gör starten långsammare. Laddningen får en
 * tidsgräns: på iPhone kan den fastna utan att något fel kommer, och då ska man ändå få ett svar.
 */
function loadSdk(ms: number) {
  return new Promise<[typeof import('@anthropic-ai/sdk'), typeof import('@anthropic-ai/sdk/helpers/json-schema')]>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new DescribeError('Claude-delen av appen laddades inte färdigt. Kontrollera att du har nät, stäng appen helt och försök igen.')),
      ms,
    )
    Promise.all([import('@anthropic-ai/sdk'), import('@anthropic-ai/sdk/helpers/json-schema')]).then(
      (modules) => {
        clearTimeout(timer)
        resolve(modules)
      },
      (error: unknown) => {
        clearTimeout(timer)
        // Felet från webbläsaren följer med inom parentes, så att det går att felsöka.
        const detail = error instanceof Error && error.message ? ` (${error.message.slice(0, 120)})` : ''
        reject(new DescribeError(`Kunde inte ladda Claude-delen av appen. Stäng appen helt och öppna den igen, så hämtas den senaste versionen.${detail}`))
      },
    )
  })
}

async function client(apiKey: string, opts: Options, defaults: { timeout: number; maxRetries: number }) {
  const [{ default: Anthropic }, { jsonSchemaOutputFormat }] = await loadSdk(opts.loadTimeout ?? LOAD_TIMEOUT)
  // Nyckeln är användarens egen och finns bara på telefonen, därför går anropet direkt från webbläsaren.
  // SDK:n väntar annars upp till tio minuter på ett svar som aldrig kommer.
  const api = new Anthropic({
    apiKey,
    dangerouslyAllowBrowser: true,
    timeout: opts.timeout ?? defaults.timeout,
    maxRetries: defaults.maxRetries,
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
  })
  return { Anthropic, format: () => jsonSchemaOutputFormat(SCHEMA), api }
}

/** Begripliga texter för felen. Ett avbrutet anrop kastar `null`. */
function explain(Anthropic: typeof import('@anthropic-ai/sdk').default, error: unknown): DescribeError | null {
  if (error instanceof Anthropic.APIUserAbortError) return null
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError)
    return new DescribeError('Nyckeln fungerar inte. Kontrollera den under Profil.', true)
  if (error instanceof Anthropic.RateLimitError) return new DescribeError('För många frågor just nu. Vänta en stund och försök igen.')
  if (error instanceof Anthropic.APIConnectionTimeoutError) return new DescribeError('Anthropic svarade inte i tid. Kontrollera att du har nät och försök igen.')
  if (error instanceof Anthropic.APIConnectionError) return new DescribeError('Kunde inte nå Anthropic. Kontrollera att du har nät.')
  if (error instanceof Anthropic.BadRequestError)
    return new DescribeError('Anthropic tog inte emot frågan. Kontrollera att det finns pengar kvar på kontot på console.anthropic.com.')
  if (error instanceof Anthropic.APIError) return new DescribeError(`Anthropic svarar inte som väntat just nu (fel ${error.status ?? 'okänt'}). Försök igen om en stund.`)
  return new DescribeError('Något gick fel. Försök igen.')
}

/** Frågar Claude. Kastar `DescribeError` med en text att visa, eller `null` om anropet avbröts. */
export async function describeMeal(description: string, apiKey: string, customFoods: Food[], opts: Options = {}): Promise<Described> {
  const { Anthropic, api, format } = await client(apiKey, opts, { timeout: 90_000, maxRetries: 1 })
  let response: BetaMessage & { parsed_output?: unknown }
  try {
    response = await api.beta.messages.parse(
      {
        model: DESCRIBE_MODEL,
        max_tokens: 16000,
        output_config: { effort: 'low', format: format() },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: [
          { type: 'text', text: systemText(), cache_control: { type: 'ephemeral' } },
          ...(customFoods.length ? [{ type: 'text' as const, text: `Egna varor, i samma format:\n${catalog(customFoods)}` }] : []),
        ],
        messages: [{ role: 'user', content: description.trim() }],
      },
      { signal: opts.signal },
    )
  } catch (error) {
    throw explain(Anthropic, error)
  }
  if (response.stop_reason === 'refusal') throw new DescribeError('Claude kunde inte svara på den beskrivningen. Försök skriva den på ett annat sätt.')
  if (response.stop_reason === 'max_tokens' || !response.parsed_output) throw new DescribeError('Svaret från Claude gick inte att läsa. Försök igen.')
  return toItems(response.parsed_output, [...customFoods, ...FOODS])
}

/** Provar nyckeln med ett gratis anrop som bara hämtar modellen. */
export async function checkKey(apiKey: string, opts: Options = {}): Promise<void> {
  const { Anthropic, api } = await client(apiKey, opts, { timeout: 15_000, maxRetries: 0 })
  try {
    await api.models.retrieve(DESCRIBE_MODEL, {}, { signal: opts.signal })
  } catch (error) {
    throw explain(Anthropic, error)
  }
}
