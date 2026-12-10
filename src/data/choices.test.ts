import { describe, expect, it } from 'vitest'
import { macroKcal } from '../lib/calc'
import { amountText, amountsFor, applyPicks, choiceSummary, fillPicks, preferred, questionsFor, usualQty } from './choices'
import { FOODS } from './foods'

const food = (id: string) => FOODS.find((f) => f.id === id)!

describe('snabbval', () => {
  it('kycklingfilé frågar om storlek och tillagning', () => {
    expect(questionsFor(food('kycklingfile')).map((q) => q.id)).toEqual(['storlek', 'tillagning'])
  })

  it('förvalen ger varan som den står i listan', () => {
    const f = food('kycklingfile')
    const v = applyPicks(f, {})
    expect(v).toMatchObject({ name: f.name, unit: f.unit, kcal: f.kcal })
  })

  it('stor stekt kycklingfilé får fett och större portion', () => {
    const v = applyPicks(food('kycklingfile'), { storlek: 'stor', tillagning: 'stekt' })
    expect(v.name).toBe('Kycklingfilé, stor, stekt')
    expect(v.kcal).toBe(Math.round((180 + 40) * 1.35 * 10) / 10)
  })

  it('grekisk yoghurt: fetthalt och enhet', () => {
    const f = food('grekisk-yoghurt')
    expect(applyPicks(f, {}).name).toBe('Grekisk yoghurt 10 %')
    const v = applyPicks(f, { fetthalt: '2 %', enhet: 'dl' })
    expect(v).toMatchObject({ name: 'Grekisk yoghurt 2 %', unit: '1 dl', kcal: 70 })
  })

  it('varor som mäts i msk får sked och deciliter, med vanlig mängd', () => {
    const f = food('hummus')
    expect(questionsFor(f)[0].id).toBe('enhet')
    const picks = fillPicks(questionsFor(f))
    expect(picks.enhet).toBe('msk')
    expect(usualQty(f, picks)).toBe(2)
    expect(applyPicks(f, picks).kcal * 2).toBeCloseTo(f.kcal)
  })

  it('egna varor och vatten har inga frågor', () => {
    expect(questionsFor({ ...food('banan'), custom: true, category: 'egna' })).toEqual([])
    expect(questionsFor(food('vatten'))).toEqual([])
  })

  it('senaste valet blir förval men mängden är den vanliga, och val som inte finns längre faller tillbaka', () => {
    const f = food('kycklingfile')
    const p = preferred(f, { picks: { storlek: 'stor', tillagning: 'finns-inte' }, qty: 2 })
    expect(p.picks).toEqual({ storlek: 'stor', tillagning: 'ugn' })
    expect(p.qty).toBe(1)
    expect(p.food.name).toBe('Kycklingfilé, stor')
  })

  it('varje fråga har ett förval som finns och unika svar', () => {
    for (const f of FOODS)
      for (const q of questionsFor(f)) {
        expect(q.options.some((o) => o.id === q.default), `${f.id}/${q.id}`).toBe(true)
        expect(new Set(q.options.map((o) => o.id)).size).toBe(q.options.length)
        expect(applyPicks(f, {}).kcal).toBeGreaterThanOrEqual(0)
      }
  })

  it('ris och pasta räknas kokt, men kan mätas okokt', () => {
    const ris = food('ris')
    expect(ris.unit).toContain('kokt')
    expect(applyPicks(ris, { enhet: 'kokt' })).toMatchObject({ unit: '1 dl kokt', kcal: 104 })
    const okokt = applyPicks(ris, { enhet: 'okokt' })
    expect(okokt).toMatchObject({ unit: '1 dl okokt', kcal: 300 })
    expect(amountText(1, okokt.unit)).toBe('1 dl okokt')
    expect(applyPicks(food('pasta'), { enhet: 'okokt' }).unit).toBe('100 g okokt')
  })

  it('chili är utan ris, och ris kan väljas till med sin näring', () => {
    const f = food('chili')
    expect(f.unit).toBe('1 tallrik (utan ris)')
    expect(applyPicks(f, {})).toMatchObject({ name: 'Chili con carne', unit: f.unit, kcal: f.kcal })
    const v = applyPicks(f, { tillbehor: 'ris' })
    expect(v).toMatchObject({ name: 'Chili con carne, med ris', unit: '1 tallrik', kcal: f.kcal + 260 })
    expect(v.macros![2]).toBeCloseTo(f.macros![2] + 57)
    expect(choiceSummary(f, { tillbehor: 'ris' }, 1)).toBe('Ris · 1 tallrik')
  })

  it('curry med ris kan tas utan, eller med något annat än det som ingår', () => {
    const f = food('kyckling-korma')
    expect(f.unit).toBe('1 portion med ris')
    const utan = applyPicks(f, { tillbehor: 'utan' })
    expect(utan).toMatchObject({ name: 'Kyckling korma, utan ris', unit: '1 portion', kcal: f.kcal - 260 })
    const pannbiff = applyPicks(food('pannbiff'), { tillbehor: 'mos' })
    expect(pannbiff.kcal).toBe(650 - 3 * 75 + 180)
  })

  it('tillbehören följer portionens storlek', () => {
    const v = applyPicks(food('chili'), { tillbehor: 'ris', portion: 'stor' })
    expect(v.kcal).toBe(Math.round((550 + 260) * 1.4 * 10) / 10)
  })

  it('varje rätt med val av tillbehör säger i enheten om det ingår', () => {
    for (const f of FOODS) {
      const q = questionsFor(f).find((x) => x.id === 'tillbehor')
      if (!q) continue
      const included = q.options.find((o) => o.id === q.default)!
      if (q.default === 'utan') expect(f.unit, f.id).toMatch(/\(utan (ris|tillbehör)\)$/)
      else expect(f.unit.endsWith(` med ${included.label.toLowerCase()}`) || f.name.toLowerCase().includes(included.label.toLowerCase()), f.id).toBe(true)
      for (const o of q.options) expect(applyPicks(f, { tillbehor: o.id }).kcal, `${f.id}/${o.id}`).toBeGreaterThan(0)
    }
  })

  it('tacos räknas styckvis, tre mjuka som förval', () => {
    const p = preferred(food('tacos'))
    expect(p).toMatchObject({ qty: 3, food: { unit: '1 st', kcal: 280 } })
    expect(applyPicks(food('tacos'), { typ: 'hard' }).kcal).toBe(180)
  })

  it('flera skivor eller styck räknas ett i taget, med den vanliga mängden som förval', () => {
    const p = preferred(food('salami'))
    expect(p).toMatchObject({ qty: 3, food: { unit: '1 skiva', kcal: 30 } })
    expect(amountText(p.qty, p.food.unit)).toBe('3 skivor')
    expect(preferred(food('sushi')).qty).toBe(10)
    expect(amountsFor(food('tacos'), {})[0]).toBe(1)
    expect(amountsFor(food('kottbullar'), {})).toEqual([1, 4, 5, 6, 7])
    expect(applyPicks(food('omelett'), {}).unit).toBe('1 ägg')
    expect(preferred({ ...food('salami'), custom: true }).qty).toBe(1)
  })

  it('brödskiva och smörgåsar har sort och bröd', () => {
    expect(applyPicks(food('brodskiva'), { sort: 'grovt' })).toMatchObject({ name: 'Brödskiva, grovt', kcal: 100 })
    expect(applyPicks(food('macka-ost'), { brod: 'knacke', smor: 'utan' })).toMatchObject({ name: 'Smörgås med ost på knäcke, utan smör', kcal: 105 })
  })

  it('pluralen stämmer', () => {
    expect(amountText(2, '1 portion (2½ dl kokt)')).toBe('2 portioner (2½ dl kokt)')
    expect(amountText(0.5, '1 skiva')).toBe('½ skiva')
    expect(amountText(2, '1 glas')).toBe('2 glas')
  })

  it('större förpackning byter enheten', () => {
    expect(applyPicks(food('lask'), { storlek: 'flaska' }).unit).toBe('1 flaska (50 cl)')
    expect(applyPicks(food('ol'), { storlek: 'halv' }).unit).toBe('50 cl')
  })

  it('mängden skrivs naturligt', () => {
    expect(amountText(2, '1 msk')).toBe('2 msk')
    expect(amountText(1.5, '1 dl')).toBe('1½ dl')
    expect(amountText(2, '2 skivor')).toBe('2 × 2 skivor')
    expect(choiceSummary(food('kycklingfile'), { storlek: 'stor', tillagning: 'stekt' }, 1)).toBe('Stor · Stekt · 1 st')
  })
})

describe('näringen följer valen', () => {
  it('stor stekt kycklingfilé: fettet från stekningen läggs till och storleken skalar allt', () => {
    const v = applyPicks(food('kycklingfile'), { storlek: 'stor', tillagning: 'stekt' })
    expect(v.macros).toEqual([48.6, 10.7, 0])
  })

  it('en annan fetthalt ändrar fettet men inte proteinet', () => {
    const f = food('grekisk-yoghurt')
    const v = applyPicks(f, { fetthalt: '0 %' })
    expect(v.macros![0]).toBe(f.macros![0])
    expect(v.macros![1]).toBeLessThan(f.macros![1])
    expect(macroKcal(v.macros!)).toBeCloseTo(v.kcal, -1)
  })

  it('vaniljkvarg har egen näring: socker, inte fett', () => {
    const v = applyPicks(food('kvarg'), { fetthalt: 'Vanilj' })
    expect(v.macros).toEqual([20, 0.4, 26])
  })

  it('styckvis räknade varor delar näringen per styck', () => {
    const f = food('fiskpinnar')
    const v = applyPicks(f, {})
    expect(v.unit).toBe('1 st')
    expect(v.macros).toEqual(f.macros!.map((g) => Math.round((g / 4) * 10) / 10))
  })

  it('egna varor utan näring får ingen', () => {
    expect(applyPicks({ ...food('banan'), id: 'egen-x', custom: true, category: 'egna', macros: undefined }, {}).macros).toBeUndefined()
  })

  // Varje enskilt val, för varje vara: näringen ska fortfarande stämma ungefär med kcal.
  it('varje val ger näring som stämmer med kcal', () => {
    const off: string[] = []
    for (const f of FOODS) {
      if (f.category === 'alkohol') continue
      const variants = [{}, ...questionsFor(f).flatMap((q) => q.options.map((o) => ({ [q.id]: o.id })))]
      for (const picks of variants) {
        const v = applyPicks(f, picks)
        const e = macroKcal(v.macros!)
        if (Math.abs(e - v.kcal) > Math.max(v.kcal * 0.2, 10)) off.push(`${f.id} ${JSON.stringify(picks)}: ${v.kcal} kcal men ${Math.round(e)}`)
      }
    }
    expect(off).toEqual([])
  })
})
