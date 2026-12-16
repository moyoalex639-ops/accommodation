import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import {
  AMENITY_OPTIONS,
  AREA_SUGGESTIONS,
  ROOM_TYPES,
  type Listing,
} from '../../shared/types'
import { api, errorMessage } from '../api'
import {
  EmptyState,
  ListingCard,
  ListingSkeleton,
  SelectMenu,
} from '../components'
import { useApp } from '../context'
import {
  IconArrow,
  IconCalendar,
  IconCheck,
  IconKey,
  IconPin,
  IconPlus,
  IconSearch,
  IconShield,
  IconWallet,
} from '../icons'

type Applied = { q: string; type: string; maxPrice: string }

const POPULAR_AREAS = ['Ascot', 'Selborne', 'Hillside', 'Famona', 'Bradfield', 'Parklands']
const BUDGETS = [
  { value: '', label: 'Any budget' },
  { value: '120', label: 'Up to $120' },
  { value: '180', label: 'Up to $180' },
  { value: '250', label: 'Up to $250' },
  { value: '350', label: 'Up to $350' },
]
const ROOM_TYPE_OPTIONS = [
  { value: '', label: 'Any room type' },
  ...ROOM_TYPES.map((roomType) => ({ value: roomType, label: roomType })),
]
const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'price_asc', label: 'Rent: low to high' },
  { value: 'price_desc', label: 'Rent: high to low' },
  { value: 'distance', label: 'Closest to NUST' },
]

const STEPS = [
  {
    icon: <IconSearch size={22} />,
    title: 'Find a place that fits',
    text: 'Search by area, room type and monthly rent. Every home is listed by a local agent.',
  },
  {
    icon: <IconCalendar size={22} />,
    title: 'Enquire, book or visit',
    text: 'Ask a question, request a spot, or pick a day and time for a viewing.',
  },
  {
    icon: <IconWallet size={22} />,
    title: 'Pay your agent directly',
    text: 'When the agent confirms your spot, they share payment details and you pay them directly.',
  },
]

function scrollToListings() {
  window.requestAnimationFrame(() => {
    document
      .getElementById('listings')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
}

export function Home() {
  const {
    session,
    profile,
    navigate,
    switchDemo,
    toast,
  } = useApp()
  const [q, setQ] = useState('')
  const [allListings, setAllListings] = useState<Listing[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [activeSuggestion, setActiveSuggestion] = useState(-1)
  const searchContainerRef = useRef<HTMLDivElement>(null)
  const [type, setType] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [applied, setApplied] = useState<Applied>({ q: '', type: '', maxPrice: '' })
  const [sort, setSort] = useState('newest')
  const [availableOnly, setAvailableOnly] = useState(true)
  const [listings, setListings] = useState<Listing[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const extraFilterCount = (type ? 1 : 0) + (maxPrice ? 1 : 0)

  useEffect(() => {
    let live = true
    setLoading(true)
    setError('')
    const params = new URLSearchParams()
    if (applied.q.trim()) params.set('q', applied.q.trim())
    if (applied.type) params.set('type', applied.type)
    if (applied.maxPrice) params.set('maxPrice', applied.maxPrice)
    params.set('sort', sort)
    params.set('available', availableOnly ? '1' : '0')
    api<{ listings: Listing[] }>(`/api/listings?${params.toString()}`)
      .then((result) => {
        if (live) setListings(result.listings)
      })
      .catch((err) => {
        if (live) setError(errorMessage(err))
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [applied, sort, availableOnly, reload])

  useEffect(() => {
    let live = true
    api<{ listings: Listing[] }>('/api/listings?available=0&sort=newest')
      .then((result) => {
        if (live) setAllListings(result.listings)
      })
      .catch(() => {
        /* suggestions are optional */
      })
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    function onDocumentMouseDown(event: MouseEvent) {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setShowSuggestions(false)
        setActiveSuggestion(-1)
      }
    }
    document.addEventListener('mousedown', onDocumentMouseDown)
    return () => document.removeEventListener('mousedown', onDocumentMouseDown)
  }, [])

  const suggestionBase = useMemo(() => {
    const seen = new Set<string>()
    const items: { id: string; label: string; kind: 'area' | 'home'; value: string }[] = []
    const add = (label: string, kind: 'area' | 'home', value: string) => {
      const key = label.trim().toLowerCase()
      if (!key || seen.has(key)) return
      seen.add(key)
      items.push({ id: `${kind}:${key}`, label: label.trim(), kind, value })
    }
    for (const area of AREA_SUGGESTIONS) add(area, 'area', area)
    for (const listing of allListings) {
      add(listing.title, 'home', listing.title)
      add(listing.area, 'area', listing.area)
      if (listing.address) add(listing.address, 'home', listing.address)
    }
    return items
  }, [allListings])

  const suggestions = useMemo(() => {
    const term = q.trim().toLowerCase()
    if (!term) return []
    return suggestionBase
      .filter((item) => item.label.toLowerCase().includes(term))
      .slice(0, 8)
  }, [suggestionBase, q])

  useEffect(() => {
    setActiveSuggestion(-1)
  }, [q])

  const hasActiveFilters = Boolean(
    applied.q || applied.type || applied.maxPrice || !availableOnly || sort !== 'newest',
  )

  function submitSearch(event: FormEvent) {
    event.preventDefault()
    setShowSuggestions(false)
    setApplied({ q, type, maxPrice })
    scrollToListings()
  }

  function chooseSuggestion(value: string) {
    setQ(value)
    setType('')
    setMaxPrice('')
    setApplied({ q: value, type: '', maxPrice: '' })
    setAvailableOnly(true)
    setShowSuggestions(false)
    setActiveSuggestion(-1)
    scrollToListings()
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!showSuggestions || suggestions.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveSuggestion((current) =>
        current < suggestions.length - 1 ? current + 1 : current,
      )
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveSuggestion((current) => (current > -1 ? current - 1 : -1))
    } else if (event.key === 'Enter') {
      if (activeSuggestion >= 0 && activeSuggestion < suggestions.length) {
        event.preventDefault()
        chooseSuggestion(suggestions[activeSuggestion].value)
      }
    } else if (event.key === 'Escape') {
      setShowSuggestions(false)
      setActiveSuggestion(-1)
    }
  }

  function searchArea(area: string) {
    setQ(area)
    setType('')
    setMaxPrice('')
    setApplied({ q: area, type: '', maxPrice: '' })
    setAvailableOnly(true)
    scrollToListings()
  }

  function resetFilters() {
    setQ('')
    setType('')
    setMaxPrice('')
    setApplied({ q: '', type: '', maxPrice: '' })
    setSort('newest')
    setAvailableOnly(true)
  }

  async function listProperty() {
    if (session?.mode === 'local') {
      if (profile?.role === 'agent') {
        navigate('/agent')
        return
      }
      try {
        await switchDemo('agent')
        navigate('/agent')
      } catch (err) {
        toast(errorMessage(err), 'error')
      }
      return
    }
    if (profile?.role === 'agent') {
      navigate('/agent')
      return
    }
    if (profile?.role === 'student') {
      toast(
        'You are signed in as a student. Sign out, then sign in with an agent account to list a home.',
        'info',
      )
      return
    }
    navigate('/signup?role=agent')
  }

  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <span className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              Student housing near NUST
            </span>
            <h1>
              Find your place.
              <br />
              <em>Feel at home.</em>
            </h1>
            <p className="hero-lead">
              Rooms, bedsitters and flats from local agents around NUST. Search
              at your own pace, then enquire, book a spot or plan a viewing.
            </p>

            <form className="search-card" onSubmit={submitSearch} role="search">
              <div className="search-top">
                <div className="field search-q" ref={searchContainerRef}>
                  <label htmlFor="search-q">Search homes</label>
                  <div className="input-with-icon">
                    <IconSearch size={18} />
                    <input
                      id="search-q"
                      type="search"
                      value={q}
                      onChange={(event) => {
                        setQ(event.target.value)
                        setShowSuggestions(true)
                      }}
                      onFocus={() => setShowSuggestions(true)}
                      onKeyDown={handleSearchKeyDown}
                      placeholder="Area, street or residence name"
                      autoComplete="off"
                      aria-autocomplete="list"
                      aria-controls="search-suggestions"
                      aria-expanded={showSuggestions && suggestions.length > 0}
                    />
                  </div>
                  {showSuggestions && suggestions.length > 0 && (
                    <ul
                      className="search-suggestions"
                      id="search-suggestions"
                      role="listbox"
                    >
                      {suggestions.map((item, index) => (
                        <li key={item.id} role="option" aria-selected={index === activeSuggestion}>
                          <button
                            type="button"
                            className={`search-suggestion${index === activeSuggestion ? ' active' : ''}`}
                            onMouseDown={(event) => {
                              event.preventDefault()
                              chooseSuggestion(item.value)
                            }}
                            onMouseEnter={() => setActiveSuggestion(index)}
                          >
                            <span className="search-suggestion-icon" aria-hidden="true">
                              {item.kind === 'area' ? <IconPin size={14} /> : <IconSearch size={14} />}
                            </span>
                            <span className="search-suggestion-label">{item.label}</span>
                            <span className="search-suggestion-kind">
                              {item.kind === 'area' ? 'Area' : 'Home'}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <button type="submit" className="btn btn-primary search-submit">
                  Search homes <IconArrow size={17} />
                </button>
                <button
                  type="button"
                  className="btn btn-outline search-expand"
                  aria-expanded={expanded}
                  aria-controls="search-filters"
                  onClick={() => setExpanded((value) => !value)}
                >
                  <IconPlus size={17} className="search-expand-icon" />
                  <span>{expanded ? 'Hide filters' : 'More filters'}</span>
                  {extraFilterCount > 0 && (
                    <span className="search-expand-count">
                      {extraFilterCount}
                    </span>
                  )}
                </button>
              </div>
              <div
                className="search-filters"
                id="search-filters"
                hidden={!expanded}
              >
                <div className="field">
                  <label htmlFor="search-type">Room type</label>
                  <SelectMenu
                    id="search-type"
                    value={type}
                    options={ROOM_TYPE_OPTIONS}
                    onChange={setType}
                  />
                </div>
                <div className="field">
                  <label htmlFor="search-budget">Monthly rent</label>
                  <SelectMenu
                    id="search-budget"
                    value={maxPrice}
                    options={BUDGETS}
                    onChange={setMaxPrice}
                  />
                </div>
              </div>
            </form>

            <ul className="hero-points">
              <li>
                <IconCheck size={15} /> Local agents list their own homes
              </li>
              <li>
                <IconCheck size={15} /> Book a viewing in a few clicks
              </li>
              <li>
                <IconCheck size={15} /> Rent is paid directly to your agent
              </li>
            </ul>
          </div>

          <div className="hero-visual">
            <div className="hero-photo-frame">
              <img
                src="/demo/hero.jpg"
                alt="A sunlit student room with a bed, desk and plants"
              />
            </div>
            <div className="hero-float float-pay">
              <span className="float-icon">
                <IconWallet size={20} />
              </span>
              <div>
                <strong>Pay your agent directly</strong>
                <span>Rent, deposit and agent fee go to your agent.</span>
              </div>
            </div>
            <div className="hero-float float-listing">
              <img src="/demo/room-2.jpg" alt="" />
              <div>
                <span className="float-kicker">Near NUST gate</span>
                <strong>Bedsitter in Selborne</strong>
                <span className="float-price">
                  $220 <small>/ month</small>
                </span>
                <span className="float-costs">
                  Deposit $220 · Agent fee $110
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="areas-strip" aria-label="Popular student areas">
        <div className="container areas-inner">
          <span className="areas-label">Popular areas</span>
          <div className="area-chips">
            {POPULAR_AREAS.map((area) => (
              <button
                key={area}
                type="button"
                className="area-chip"
                onClick={() => searchArea(area)}
              >
                <IconPin size={13} /> {area}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="section listings-section" id="listings">
        <div className="container">
          <div className="section-head">
            <div>
              <span className="eyebrow">Browse homes</span>
              <h2>
                {applied.q || applied.type || applied.maxPrice
                  ? 'Homes that match your search'
                  : 'Homes around campus'}
              </h2>
            </div>
            <span className="result-count" aria-live="polite">
              {loading
                ? 'Searching…'
                : `${listings.length} ${listings.length === 1 ? 'home' : 'homes'} found`}
            </span>
          </div>

          <div className="results-toolbar">
            <label className="check-field">
              <input
                type="checkbox"
                checked={availableOnly}
                onChange={(event) => setAvailableOnly(event.target.checked)}
              />
              <span>Available homes only</span>
            </label>
            <div className="toolbar-right">
              {hasActiveFilters && (
                <button
                  type="button"
                  className="text-btn"
                  onClick={resetFilters}
                >
                  Clear filters
                </button>
              )}
              <div className="sort-field">
                <span>Sort by</span>
                <SelectMenu
                  value={sort}
                  options={SORT_OPTIONS}
                  onChange={setSort}
                  ariaLabel="Sort homes"
                />
              </div>
            </div>
          </div>

          {error ? (
            <div className="error-panel" role="alert">
              <p>{error}</p>
              <button
                type="button"
                className="btn btn-primary btn-small"
                onClick={() => setReload((value) => value + 1)}
              >
                Try again
              </button>
            </div>
          ) : loading ? (
            <div className="listings-grid" aria-label="Loading homes">
              {Array.from({ length: 6 }).map((_, index) => (
                <ListingSkeleton key={index} />
              ))}
            </div>
          ) : listings.length === 0 ? (
            <EmptyState icon={<IconSearch size={26} />} title="No homes match that search yet.">
              <p>
                Try a wider budget, another room type, or search for a nearby
                area such as Ascot or Selborne.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  onClick={resetFilters}
                >
                  Show all homes
                </button>
              )}
            </EmptyState>
          ) : (
            <div className="listings-grid">
              {listings.map((listing, index) => (
                <ListingCard key={listing.id} listing={listing} index={index} />
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="section how-section">
        <div className="container">
          <div className="section-head">
            <div>
              <span className="eyebrow">How CampusKey works</span>
              <h2>From search to front door, keep it simple.</h2>
            </div>
          </div>
          <div className="steps-grid">
            {STEPS.map((step, index) => (
              <article className="step-card" key={step.title}>
                <div className="step-top">
                  <span className="step-number">0{index + 1}</span>
                  <span className="step-icon">{step.icon}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
          <div className="payment-callout">
            <span className="payment-icon">
              <IconShield size={26} />
            </span>
            <div>
              <h3>Your rent goes straight to your agent.</h3>
              <p>
                CampusKey is a listing and enquiry platform. We do not collect
                rent, deposits or agent fees. Pay only the agent, only after
                they confirm your spot, and always ask for a receipt.
              </p>
            </div>
            <IconKey size={64} className="payment-watermark" />
          </div>
        </div>
      </section>

      <section className="section agent-cta-section">
        <div className="container">
          <div className="agent-cta">
            <div className="agent-cta-copy">
              <span className="eyebrow light">For agents and landlords</span>
              <h2>Have a room students will love?</h2>
              <p>
                List your property in minutes. Manage enquiries, confirm
                bookings, set viewing times, and collect payment directly from
                your student.
              </p>
              <ul className="cta-list">
                <li>
                  <IconCheck size={16} /> Publish a home with photos and its
                  location
                </li>
                <li>
                  <IconCheck size={16} /> Keep all requests in one workspace
                </li>
                <li>
                  <IconCheck size={16} /> No platform payment cuts or payouts
                </li>
              </ul>
              <button type="button" className="btn btn-clay" onClick={() => void listProperty()}>
                List a property <IconArrow size={17} />
              </button>
            </div>
            <div className="agent-cta-art" aria-hidden="true">
              <div className="cta-ticket">
                <span className="cta-ticket-top">New enquiry</span>
                <strong>“Is the Ascot room still open?”</strong>
                <span className="cta-ticket-foot">
                  <span className="mini-avatar">TM</span>
                  <span>Reply from your workspace</span>
                </span>
              </div>
              <div className="cta-ring ring-one" />
              <div className="cta-ring ring-two" />
            </div>
          </div>
        </div>
      </section>

      <section className="section amenity-note">
        <div className="container">
          <span className="amenity-note-label">Students often look for</span>
          <div className="amenity-note-list">
            {AMENITY_OPTIONS.slice(0, 7).map((item) => (
              <span key={item}>{item}</span>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
