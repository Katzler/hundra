import { useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { AddSheet } from '../components/AddSheet'
import { BackupCard, backupDue } from '../components/BackupCard'
import { CalendarSheet } from '../components/CalendarSheet'
import { FavoritesSheet } from '../components/FavoritesSheet'
import { FavoriteWheel } from '../components/FavoriteWheel'
import { EntryRow } from '../components/FoodRow'
import { BarcodeIcon, CalendarIcon, ChevronLeft, ChevronRight, DropIcon, MinusIcon, PlusIcon, SearchIcon } from '../components/icons'
import { MealSheet } from '../components/MealSheet'
import { Ring } from '../components/Ring'
import { SwipeRow } from '../components/SwipeRow'
import { preferred } from '../data/choices'
import { budgetFor, dayMacros, entryKcal, formatGlasses, formatPoints, formatQty, GLASS_ML, macroTargets, toPoints, waterTarget, type Entry } from '../lib/calc'
import { addDays, dayLong, dayTitle, resolveDay, type DateKey, type PickedDay } from '../lib/dates'
import { flyToEntries, type FlyOrigin } from '../lib/fly'
import { useToday } from '../lib/hooks'
import { haptic, useUI } from '../store/ui'
import { itemOf, macroLookup, mealItemOf, sameItem, useStore, type FavoriteGroup, type MealItem, type QuickItem } from '../store/useStore'

/** Under så här många poäng kan en passerad dag vara ofullständig. */
const SHORT_DAY = 35

export function Today() {
  const today = useToday()
  const [picked, setPicked] = useState<PickedDay | null>(null)
  const date = resolveDay(picked, today)
  const goTo = (d: DateKey) => setPicked(d < today ? { date: d, on: today } : null)
  const [adding, setAdding] = useState(false)
  // Arket öppnades med streckkodsknappen, och kameran ska starta direkt.
  const [scanOnOpen, setScanOnOpen] = useState(false)
  // Det man hinner skriva i fältet på Idag innan fokus har flyttats till arket.
  const [typed, setTyped] = useState('')
  const [editGroup, setEditGroup] = useState<FavoriteGroup | null>(null)
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [mealSource, setMealSource] = useState<{ items: MealItem[] } | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const entries = useStore((s) => s.entries)
  const history = useStore((s) => s.budgetHistory)
  const lastChoices = useStore((s) => s.lastChoices)
  const excludedDays = useStore((s) => s.excludedDays)
  const goal = useStore((s) => s.goal)
  const showMacros = useStore((s) => s.showMacros)
  const trackedMacros = useStore((s) => s.trackedMacros)
  const profile = useStore((s) => s.profile)
  const showWater = useStore((s) => s.showWater)
  const waterLog = useStore((s) => s.water)
  const addWater = useStore((s) => s.addWater)
  const customFoods = useStore((s) => s.customFoods)
  const showBackup = useStore((s) => backupDue(s))
  const addFood = useStore((s) => s.addFood)
  const logMeal = useStore((s) => s.logMeal)
  const setDayEntries = useStore((s) => s.setDayEntries)
  const setQty = useStore((s) => s.setQty)
  const removeEntry = useStore((s) => s.removeEntry)
  const restoreEntry = useStore((s) => s.restoreEntry)
  const toggleExcludedDay = useStore((s) => s.toggleExcludedDay)
  const showToast = useUI((s) => s.showToast)

  const budget = budgetFor(date, history)
  const dayEntries = useMemo(() => entries.filter((e) => e.date === date).sort((a, b) => a.at - b.at), [entries, date])
  const total = toPoints(dayEntries.reduce((s, e) => s + entryKcal(e), 0), budget)
  const lookup = useMemo(() => macroLookup(customFoods), [customFoods])
  const macros = useMemo(() => {
    if (!showMacros || !profile) return null
    const { total, unknownKcal } = dayMacros(dayEntries, date, lookup)
    const tracked = [0, 1, 2].filter((i) => trackedMacros[i])
    return { value: total, target: macroTargets(profile, budget, goal), tracked, unknownPoints: toPoints(unknownKcal, budget) }
  }, [showMacros, trackedMacros, profile, dayEntries, date, lookup, budget, goal])
  const water = showWater && profile ? { ml: waterLog[date] ?? 0, target: waterTarget(profile) } : null
  const isToday = date === today
  const excluded = excludedDays.includes(date)
  // Loggar man på en annan dag än idag ska bekräftelsen säga det.
  const dayNote = isToday ? '' : ` · ${dayTitle(date, today)}`

  // Flyttar fokus till arkets sökfält med markören sist. Tangentbordet är redan uppe, så iOS släpper igenom det.
  const focusSearch = () => {
    const el = searchRef.current
    if (!el || document.activeElement === el) return
    el.focus({ preventScroll: true })
    el.setSelectionRange(el.value.length, el.value.length)
  }

  const openAdd = () => {
    flushSync(() => setAdding(true))
    focusSearch()
    // iOS vägrar ibland medan fokushändelsen pågår, så försök igen när arket har ritats.
    requestAnimationFrame(focusSearch)
    setTimeout(focusSearch, 100)
  }

  // Utan tangentbord: arket öppnas och kameran startar.
  const openScan = () => {
    haptic()
    setScanOnOpen(true)
    setAdding(true)
  }

  const closeAdd = () => {
    setAdding(false)
    setScanOnOpen(false)
    setTyped('')
  }

  // Raderna som ett tillägg skapade eller ändrade, så att ikonen kan flyga dit.
  const changedSince = (before: Entry[]) => {
    const qty = new Map(before.map((e) => [e.id, e.qty]))
    return useStore
      .getState()
      .entries.filter((e) => e.date === date && qty.get(e.id) !== e.qty)
      .map((e) => e.id)
  }

  const quickAdd = (item: QuickItem, from?: FlyOrigin) => {
    haptic()
    const before = useStore.getState().entries.filter((e) => e.date === date)
    if (item.kind === 'meal') {
      logMeal(item.meal.id, date)
      flyToEntries(from, changedSince(before))
      showToast(`${item.meal.name} tillagd${dayNote}`, { label: 'Ångra', run: () => setDayEntries(date, before) })
      return
    }
    // Snabbvalen lägger till samma som sist, t.ex. stor stekt kycklingfilé.
    const { food, qty } = preferred(item.food, lastChoices[item.food.id])
    addFood(food, date, qty)
    flyToEntries(from, changedSince(before))
    showToast(`${food.name} +${formatQty(qty)}${dayNote}`, {
      label: 'Ångra',
      run: () => {
        const e = useStore.getState().entries.find((x) => x.date === date && sameItem(x, itemOf(food, qty)))
        if (e) setQty(e.id, e.qty - qty)
      },
    })
  }

  const remove = (id: string) => {
    const removed = removeEntry(id)
    if (removed) showToast(`${removed.name} borttagen`, { label: 'Ångra', run: () => restoreEntry(removed) })
  }

  return (
    <main className="screen today">
      <header className="day-header">
        <button type="button" className="day-heading" onClick={() => setCalendarOpen(true)} aria-label={`${dayLong(date)}. Öppna kalendern.`}>
          <span className="eyebrow">
            {dayLong(date)} <CalendarIcon size={13} />
          </span>
          <h1 className="large-title">{dayTitle(date, today)}</h1>
        </button>
        <div className="day-nav">
          <button type="button" className="icon-btn" onClick={() => goTo(addDays(date, -1))} aria-label="Föregående dag">
            <ChevronLeft />
          </button>
          <button type="button" className="icon-btn" onClick={() => goTo(addDays(date, 1))} disabled={isToday} aria-label="Nästa dag">
            <ChevronRight />
          </button>
        </div>
      </header>

      <section className="ring-section">
        <Ring value={total} goal={goal} macros={macros} water={water} />
        {water && (
          <div className="water-row">
            <button
              type="button"
              className="water-btn"
              onClick={() => {
                haptic()
                addWater(date, -GLASS_ML)
              }}
              disabled={water.ml <= 0}
              aria-label="Ta bort ett glas vatten"
            >
              <MinusIcon size={16} />
            </button>
            <span className="water-label" aria-live="polite">
              <DropIcon size={15} />
              {formatGlasses(water.ml)} <span className="muted">av {formatGlasses(water.target)} glas</span>
            </span>
            <button
              type="button"
              className="water-btn is-add"
              onClick={() => {
                haptic()
                addWater(date, GLASS_ML)
              }}
              aria-label="Lägg till ett glas vatten"
            >
              <PlusIcon size={16} />
            </button>
          </div>
        )}
        {macros && macros.unknownPoints >= 0.5 && (
          <p className="macro-unknown">{formatPoints(macros.unknownPoints)} p utan näringsvärden räknas inte med</p>
        )}
      </section>

      {/* Ett riktigt fält, så att iOS visar tangentbordet vid trycket. Fokus flyttas sedan till arkets sökfält. */}
      {/* Medan arket är öppet kan fältet ha kvar fokus, och iOS ritar då markören ovanpå arket. */}
      {/* Streckkodsknappen ligger utanför etiketten: ett tryck i etiketten ger fältet fokus och tar fram tangentbordet. */}
      <div className={`search-field ${adding ? 'is-behind' : ''}`}>
        <label className="search-field-label">
          <SearchIcon size={17} />
          <span className="search-field-input">
            <input
              type="search"
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value)
                focusSearch()
              }}
              onFocus={openAdd}
              aria-label="Sök, skanna eller beskriv"
              autoComplete="off"
              tabIndex={adding ? -1 : 0}
            />
            {/* En egen platshållare, eftersom en vanlig inte kan ha ett ord i en annan färg. */}
            {!typed && (
              <span className="search-placeholder" aria-hidden>
                Sök, Scanna, eller{' '}
                <span className="bounce-word">
                  {[...'Beskriv'].map((c, i) => (
                    <span key={i} style={{ animationDelay: `${i * 0.06}s` }}>
                      {c}
                    </span>
                  ))}
                </span>
              </span>
            )}
          </span>
        </label>
        <button type="button" className="search-field-scan" onClick={openScan} aria-label="Skanna streckkod" tabIndex={adding ? -1 : 0}>
          <BarcodeIcon size={21} />
        </button>
      </div>

      {!isToday && dayEntries.length > 0 && (
        <section className={`card exclude-card ${total < SHORT_DAY ? 'is-short' : ''}`}>
          {total < SHORT_DAY && !excluded && (
            <p className="small">Den här dagen ser kort ut. Glömde du något? Logga det i efterhand, eller räkna inte med dagen.</p>
          )}
          <label className="toggle-row">
            <span className="row-title">Räkna med i snittet</span>
            <input type="checkbox" className="switch" checked={!excluded} onChange={() => toggleExcludedDay(date)} />
          </label>
        </section>
      )}

      <section aria-labelledby="quick-title">
        <h2 className="section-title" id="quick-title">
          Favoriter
        </h2>
        <FavoriteWheel budgetKcal={budget} onAdd={quickAdd} onEdit={setEditGroup} />
      </section>

      <section aria-labelledby="day-title">
        <h2 className="section-title" id="day-title">
          {isToday ? 'Dagens mat' : 'Den här dagen'}
          {dayEntries.length > 0 && <span className="section-meta">{formatPoints(total)} p</span>}
        </h2>
        {dayEntries.length > 0 ? (
          <div className="group">
            {dayEntries.map((e) => (
              <SwipeRow key={e.id} onDelete={() => remove(e.id)}>
                <EntryRow entry={e} points={toPoints(entryKcal(e), budget)} onQty={(q) => (q <= 0 ? remove(e.id) : setQty(e.id, q))} />
              </SwipeRow>
            ))}
          </div>
        ) : (
          <div className="empty-card">
            <p>
              Sök efter mat ovan eller tryck på en favorit.
            </p>
          </div>
        )}
        {dayEntries.length > 0 && (
          <div className="day-actions">
            {dayEntries.some((e) => e.foodId !== 'snabbpoang') && (
              <button
                type="button"
                className="link-btn"
                onClick={() =>
                  setMealSource({
                    items: dayEntries.filter((e) => e.foodId !== 'snabbpoang').map(mealItemOf),
                  })
                }
              >
                Spara som måltid
              </button>
            )}
          </div>
        )}
      </section>

      {showBackup && isToday && <BackupCard />}

      <CalendarSheet
        open={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        today={today}
        selected={date}
        entries={entries}
        history={history}
        excluded={excludedDays}
        onPick={goTo}
      />
      <MealSheet source={mealSource} budgetKcal={budget} onClose={() => setMealSource(null)} />
      <FavoritesSheet group={editGroup} onClose={() => setEditGroup(null)} budgetKcal={budget} />
      <AddSheet open={adding} date={date} typed={typed} scan={scanOnOpen} onClose={closeAdd} inputRef={searchRef} />
    </main>
  )
}
