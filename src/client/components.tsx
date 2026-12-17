import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react'
import type { Listing, Profile, Role } from '../shared/types'
import {
  errorMessage,
  localToday,
  money,
  spotsLabel,
  statusLabel,
  statusTone,
} from './api'
import { useApp } from './context'
import { clearNeonAccessToken, neonAuthClient } from './neon-auth'
import {
  IconArrow,
  IconBed,
  IconCalendar,
  IconCheck,
  IconChevron,
  IconClose,
  IconKey,
  IconPin,
} from './icons'

/* --------------------------------------------------------- date wheel picker */

const WHEEL_ITEM_HEIGHT = 34
const WHEEL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

function parseIsoParts(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return { year, month: month - 1, day }
}

function isoFromParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
}

function clampDateString(value: string, min: string, max: string): string {
  if (value < min) return min
  if (value > max) return max
  return value
}

function formatPickedDate(value: string): string {
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function WheelDatePicker({
  id,
  value,
  onChange,
  minDate,
  maxDate,
  defaultDate,
  placeholder = 'Choose a date',
  clearable = false,
  disabled = false,
}: {
  id?: string
  value: string
  onChange: (value: string) => void
  minDate?: string
  maxDate?: string
  defaultDate?: string
  placeholder?: string
  clearable?: boolean
  disabled?: boolean
}) {
  const autoId = useId()
  const baseId = id ?? autoId
  const panelId = `${baseId}-wheel-panel`
  const today = localToday()
  const currentYear = Number(today.slice(0, 4))
  const effectiveMin = minDate ?? `${currentYear - 80}-01-01`
  const effectiveMax = maxDate ?? `${currentYear + 5}-12-31`
  const minParts = parseIsoParts(effectiveMin)
  const maxParts = parseIsoParts(effectiveMax)
  const startDate = clampDateString(
    value || defaultDate || effectiveMin,
    effectiveMin,
    effectiveMax,
  )

  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(startDate)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const dayRef = useRef<HTMLDivElement>(null)
  const monthRef = useRef<HTMLDivElement>(null)
  const yearRef = useRef<HTMLDivElement>(null)

  const draftDate = clampDateString(
    draft || startDate,
    effectiveMin,
    effectiveMax,
  )
  const parts = parseIsoParts(draftDate)

  const years: number[] = []
  for (let year = minParts.year; year <= maxParts.year; year += 1)
    years.push(year)

  const months: number[] = []
  for (let month = 0; month < 12; month += 1) {
    if (parts.year === minParts.year && month < minParts.month) continue
    if (parts.year === maxParts.year && month > maxParts.month) continue
    months.push(month)
  }

  const days: number[] = []
  const monthDays = daysInMonth(parts.year, parts.month)
  for (let day = 1; day <= monthDays; day += 1) {
    if (
      parts.year === minParts.year &&
      parts.month === minParts.month &&
      day < minParts.day
    )
      continue
    if (
      parts.year === maxParts.year &&
      parts.month === maxParts.month &&
      day > maxParts.day
    )
      continue
    days.push(day)
  }

  function updateDraft(next: { year?: number; month?: number; day?: number }) {
    const current = parseIsoParts(draftDate)
    const year = next.year ?? current.year
    let month = next.month ?? current.month
    let day = next.day ?? current.day
    const minMonth = year === minParts.year ? minParts.month : 0
    const maxMonth = year === maxParts.year ? maxParts.month : 11
    month = Math.min(maxMonth, Math.max(minMonth, month))
    day = Math.min(day, daysInMonth(year, month))
    const minDay =
      year === minParts.year && month === minParts.month ? minParts.day : 1
    const maxDay =
      year === maxParts.year && month === maxParts.month
        ? Math.min(maxParts.day, daysInMonth(year, month))
        : daysInMonth(year, month)
    day = Math.min(maxDay, Math.max(minDay, day))
    setDraft(clampDateString(isoFromParts(year, month, day), effectiveMin, effectiveMax))
  }

  function openPicker() {
    if (disabled) return
    setDraft(startDate)
    setOpen(true)
  }

  function closePicker() {
    setOpen(false)
    triggerRef.current?.focus()
  }

  function chooseIndex(
    part: 'day' | 'month' | 'year',
    list: number[],
    index: number,
  ) {
    const next = list[index]
    if (next === undefined) return
    const column =
      part === 'day'
        ? dayRef.current
        : part === 'month'
          ? monthRef.current
          : yearRef.current
    if (column) column.scrollTop = index * WHEEL_ITEM_HEIGHT
    if (part === 'day') updateDraft({ day: next })
    else if (part === 'month') updateDraft({ month: next })
    else updateDraft({ year: next })
  }

  function handleScroll(part: 'day' | 'month' | 'year', list: number[]) {
    const column =
      part === 'day'
        ? dayRef.current
        : part === 'month'
          ? monthRef.current
          : yearRef.current
    if (!column || list.length === 0) return
    const index = Math.max(
      0,
      Math.min(
        list.length - 1,
        Math.round(column.scrollTop / WHEEL_ITEM_HEIGHT),
      ),
    )
    const next = list[index]
    const current = parseIsoParts(draftDate)
    if (part === 'day' && next !== current.day) updateDraft({ day: next })
    else if (part === 'month' && next !== current.month) updateDraft({ month: next })
    else if (part === 'year' && next !== current.year) updateDraft({ year: next })
  }

  function handleColumnKey(
    part: 'day' | 'month' | 'year',
    list: number[],
    event: ReactKeyboardEvent<HTMLDivElement>,
  ) {
    const current =
      part === 'day'
        ? parts.day
        : part === 'month'
          ? parts.month
          : parts.year
    const index = Math.max(0, list.indexOf(current))
    let next = index
    if (event.key === 'ArrowUp') next = Math.max(0, index - 1)
    else if (event.key === 'ArrowDown') next = Math.min(list.length - 1, index + 1)
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = list.length - 1
    else return
    event.preventDefault()
    chooseIndex(part, list, next)
  }

  useLayoutEffect(() => {
    if (!open) return
    const selected = parseIsoParts(draftDate)
    const positions: [HTMLDivElement | null, number][] = [
      [dayRef.current, days.indexOf(selected.day)],
      [monthRef.current, months.indexOf(selected.month)],
      [yearRef.current, years.indexOf(selected.year)],
    ]
    for (const [column, index] of positions) {
      if (!column || index < 0) continue
      const target = index * WHEEL_ITEM_HEIGHT
      if (Math.abs(column.scrollTop - target) > 1) column.scrollTop = target
    }
  }, [open, draftDate, effectiveMin, effectiveMax])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  return (
    <div
      className="select-menu date-wheel"
      ref={containerRef}
      data-open={open ? 'true' : 'false'}
    >
      <button
        type="button"
        id={id}
        ref={triggerRef}
        className="select-trigger date-wheel-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openPicker())}
      >
        <span className="date-wheel-display">
          <IconCalendar size={17} />
          <span className={value ? '' : 'date-wheel-placeholder'}>
            {value ? formatPickedDate(value) : placeholder}
          </span>
        </span>
        <IconChevron size={16} className="select-chevron" />
      </button>
      <div
        className="date-wheel-panel"
        id={panelId}
        role="dialog"
        aria-label="Choose a date"
        aria-hidden={!open}
      >
        <div className="wheel-frame">
          <span className="wheel-highlight" aria-hidden="true" />
          <div className="wheel-columns">
            <div
              className="wheel-column"
              role="listbox"
              aria-label="Day"
              aria-activedescendant={`${baseId}-day-${Math.max(0, days.indexOf(parts.day))}`}
              tabIndex={open ? 0 : -1}
              ref={dayRef}
              onScroll={() => handleScroll('day', days)}
              onKeyDown={(event) => handleColumnKey('day', days, event)}
            >
              {days.map((day, index) => (
                <div
                  key={day}
                  id={`${baseId}-day-${index}`}
                  role="option"
                  aria-selected={day === parts.day}
                  className="wheel-item"
                  data-selected={day === parts.day ? 'true' : 'false'}
                  onClick={() => chooseIndex('day', days, index)}
                >
                  {day}
                </div>
              ))}
            </div>
            <div
              className="wheel-column"
              role="listbox"
              aria-label="Month"
              aria-activedescendant={`${baseId}-month-${Math.max(0, months.indexOf(parts.month))}`}
              tabIndex={open ? 0 : -1}
              ref={monthRef}
              onScroll={() => handleScroll('month', months)}
              onKeyDown={(event) => handleColumnKey('month', months, event)}
            >
              {months.map((month, index) => (
                <div
                  key={month}
                  id={`${baseId}-month-${index}`}
                  role="option"
                  aria-selected={month === parts.month}
                  className="wheel-item"
                  data-selected={month === parts.month ? 'true' : 'false'}
                  onClick={() => chooseIndex('month', months, index)}
                >
                  {WHEEL_MONTHS[month]}
                </div>
              ))}
            </div>
            <div
              className="wheel-column"
              role="listbox"
              aria-label="Year"
              aria-activedescendant={`${baseId}-year-${Math.max(0, years.indexOf(parts.year))}`}
              tabIndex={open ? 0 : -1}
              ref={yearRef}
              onScroll={() => handleScroll('year', years)}
              onKeyDown={(event) => handleColumnKey('year', years, event)}
            >
              {years.map((year, index) => (
                <div
                  key={year}
                  id={`${baseId}-year-${index}`}
                  role="option"
                  aria-selected={year === parts.year}
                  className="wheel-item"
                  data-selected={year === parts.year ? 'true' : 'false'}
                  onClick={() => chooseIndex('year', years, index)}
                >
                  {year}
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="wheel-actions">
          {clearable && (
            <button
              type="button"
              className="btn btn-small btn-quiet"
              disabled={!value && !draft}
              onClick={() => {
                onChange('')
                setOpen(false)
                triggerRef.current?.focus()
              }}
            >
              Clear
            </button>
          )}
          <button
            type="button"
            className="btn btn-small btn-quiet"
            onClick={() => {
              setOpen(false)
              triggerRef.current?.focus()
            }}
          >
            Cancel
          </button>
          <button type="button" className="btn btn-small btn-primary" onClick={() => { onChange(draftDate); closePicker() }}>
            Done
          </button>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------ select menu */

export type SelectOption = { value: string; label: string }

export function SelectMenu({
  id,
  value,
  options,
  onChange,
  disabled = false,
  className = '',
  ariaLabel,
}: {
  id?: string
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
  disabled?: boolean
  className?: string
  ariaLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const autoId = useId()
  const baseId = id ?? autoId
  const listId = `${baseId}-list`
  const selectedIndex = options.findIndex((option) => option.value === value)
  const selected = options[selectedIndex] ?? options[0]

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  useEffect(() => {
    if (!open) return
    document
      .getElementById(`${baseId}-option-${activeIndex}`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex, baseId])

  function openMenu() {
    if (disabled) return
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0)
    setOpen(true)
  }

  function choose(option: SelectOption) {
    onChange(option.value)
    setOpen(false)
    triggerRef.current?.focus()
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (disabled) return
    if (!open) {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        event.preventDefault()
        openMenu()
      }
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => (index + 1) % options.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => (index - 1 + options.length) % options.length)
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActiveIndex(options.length - 1)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      const option = options[activeIndex]
      if (option) choose(option)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div
      className={`select-menu ${className}`.trim()}
      ref={containerRef}
      data-open={open ? 'true' : 'false'}
    >
      <button
        type="button"
        id={id}
        ref={triggerRef}
        className="select-trigger"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={
          open ? `${baseId}-option-${activeIndex}` : undefined
        }
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleKeyDown}
      >
        <span className="select-value">{selected?.label ?? ''}</span>
        <IconChevron size={16} className="select-chevron" />
      </button>
      <ul className="select-panel" id={listId} role="listbox">
        {options.map((option, index) => {
          const isSelected = option.value === value
          return (
            <li key={option.value} role="presentation">
              <button
                type="button"
                id={`${baseId}-option-${index}`}
                role="option"
                aria-selected={isSelected}
                tabIndex={-1}
                className="select-option"
                data-active={index === activeIndex ? 'true' : 'false'}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(option)}
              >
                <span>{option.label}</span>
                {isSelected && <IconCheck size={15} />}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/* ------------------------------------------------------------ pill glide */

/**
 * Moves one shared highlight to whichever child has `data-pill-active="true"`.
 * The parent gets a ref, a ready flag, and the indicator style.
 */
export function usePillGlide(activeKey: string, count?: number) {
  const [node, setNode] = useState<HTMLDivElement | null>(null)
  const [rect, setRect] = useState<{
    x: number
    y: number
    width: number
    height: number
  } | null>(null)
  const [ready, setReady] = useState(false)

  useLayoutEffect(() => {
    if (!node) {
      setRect(null)
      return
    }
    let settleTimer: number | null = null
    let observer: ResizeObserver | null = null

    const measure = () => {
      const active = node.querySelector<HTMLElement>('[data-pill-active="true"]')
      if (!active) {
        setRect(null)
        return
      }
      const box = node.getBoundingClientRect()
      const pill = active.getBoundingClientRect()
      const next = {
        x: pill.left - box.left - node.clientLeft,
        y: pill.top - box.top - node.clientTop,
        width: pill.width,
        height: pill.height,
      }
      setRect((previous) =>
        previous &&
        previous.x === next.x &&
        previous.y === next.y &&
        previous.width === next.width &&
        previous.height === next.height
          ? previous
          : next,
      )
    }

    measure()
    // Enable the glide only after the first position is painted.
    settleTimer = window.setTimeout(() => {
      measure()
      setReady(true)
    }, 30)

    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure)
      observer.observe(node)
      const active = node.querySelector<HTMLElement>('[data-pill-active="true"]')
      if (active) observer.observe(active)
    }
    window.addEventListener('resize', measure)
    document.fonts?.ready.then(measure).catch(() => undefined)

    return () => {
      if (settleTimer !== null) window.clearTimeout(settleTimer)
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [node, activeKey, count])

  return {
    ref: setNode,
    ready,
    style: rect
      ? {
          transform: `translate3d(${rect.x}px, ${rect.y}px, 0)`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
        }
      : { opacity: 0 },
  }
}

/* --------------------------------------------------------- hold to confirm */

export function HoldToConfirm({
  onConfirm,
  busy,
  disabled,
  label,
  busyLabel,
  icon,
  className = '',
}: {
  onConfirm: () => void
  busy?: boolean
  disabled?: boolean
  label: string
  busyLabel: string
  icon?: ReactNode
  className?: string
}) {
  const HOLD_MS = 1300
  const [progress, setProgress] = useState(0)
  const holding = useRef(false)
  const timer = useRef<number | null>(null)
  const startAt = useRef(0)
  const confirmRef = useRef(onConfirm)
  confirmRef.current = onConfirm
  const blocked = Boolean(busy || disabled)

  function stopTimer() {
    if (timer.current !== null) {
      window.clearInterval(timer.current)
      timer.current = null
    }
  }

  function cancelHold() {
    holding.current = false
    stopTimer()
    setProgress(0)
  }

  function beginHold() {
    if (blocked || holding.current) return
    holding.current = true
    startAt.current = performance.now()
    setProgress(0.001)
    stopTimer()
    // A timer keeps the hold working even when the tab is in the background.
    timer.current = window.setInterval(() => {
      if (!holding.current) return
      const next = Math.min(1, (performance.now() - startAt.current) / HOLD_MS)
      setProgress(next)
      if (next >= 1) {
        holding.current = false
        stopTimer()
        confirmRef.current()
      }
    }, 16)
  }

  useEffect(() => {
    if (blocked) cancelHold()
  }, [blocked])

  useEffect(
    () => () => {
      holding.current = false
      stopTimer()
    },
    [],
  )

  const holdingNow = progress > 0 && !blocked

  return (
    <button
      type="button"
      className={`btn hold-button ${className}`.trim()}
      disabled={blocked}
      aria-label={busy ? busyLabel : label}
      onPointerDown={(event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return
        event.preventDefault()
        event.currentTarget.focus()
        try {
          event.currentTarget.setPointerCapture(event.pointerId)
        } catch {
          // Synthetic or already-released pointers cannot be captured.
        }
        beginHold()
      }}
      onPointerUp={cancelHold}
      onPointerCancel={cancelHold}
      onLostPointerCapture={() => {
        if (holding.current) cancelHold()
      }}
      onKeyDown={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        event.preventDefault()
        if (!event.repeat) beginHold()
      }}
      onKeyUp={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        event.preventDefault()
        cancelHold()
      }}
      onBlur={cancelHold}
      onContextMenu={(event) => event.preventDefault()}
      onClick={(event) => event.preventDefault()}
    >
      <span
        className="hold-fill"
        style={{ transform: `scaleX(${progress})` }}
        aria-hidden="true"
      />
      <span className="hold-label">
        {!busy && holdingNow ? null : icon}
        {busy ? busyLabel : holdingNow ? 'Keep holding…' : label}
      </span>
    </button>
  )
}

/* ------------------------------------------------------------------ brand */

export function Brand({ onClick }: { onClick?: () => void }) {
  return (
    <a
      className="brand"
      href="/"
      onClick={(event) => {
        if (!onClick) return
        event.preventDefault()
        onClick()
      }}
    >
      <span className="brand-mark">
        <IconKey size={19} />
      </span>
      <span className="brand-name">CampusKey</span>
    </a>
  )
}

/* ----------------------------------------------------------------- header */

export function Header() {
  const { session, profile, path, navigate, switchDemo, toast, refreshSession } = useApp()
  const [switching, setSwitching] = useState<'student' | 'agent' | null>(null)
  const mode = session?.mode
  const user = session?.user
  const role = profile?.role ?? null
  const demoGlide = usePillGlide(role ?? '', 2)

  async function chooseDemo(identity: 'student' | 'agent') {
    if (switching || role === identity) return
    setSwitching(identity)
    try {
      await switchDemo(identity)
      navigate(identity === 'agent' ? '/agent' : '/dashboard')
    } catch (error) {
      toast(errorMessage(error), 'error')
    } finally {
      setSwitching(null)
    }
  }

  function handleForAgents() {
    if (mode === 'local') {
      void chooseDemo('agent')
      return
    }
    if (role === 'agent') {
      navigate('/agent')
      return
    }
    if (role === 'student') {
      toast(
        'You are signed in as a student. Sign out, then sign in with an agent account to list a home.',
        'info',
      )
      return
    }
    navigate('/signup?role=agent')
  }

  function handleWorkspace() {
    if (!profile) {
      navigate(user ? '/welcome' : '/login')
      return
    }
    navigate(profile.role === 'admin' ? '/admin' : profile.role === 'agent' ? '/agent' : '/dashboard')
  }

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Brand onClick={() => navigate('/')} />
        <nav className="main-nav" aria-label="Main">
          <button type="button" className="nav-link" onClick={() => navigate('/')}>
            Find a home
          </button>
          <button type="button" className="nav-link" onClick={handleForAgents}>
            For agents
          </button>
          {role === 'admin' && <button type="button" className="nav-link" onClick={() => navigate('/admin')}>Admin</button>}
        </nav>
        <div className="header-actions">
          {mode === 'local' && (
            <div
              className="demo-switch pill-glide-group"
              role="group"
              aria-label="Demo account"
              ref={demoGlide.ref}
              data-pill-ready={demoGlide.ready ? 'true' : 'false'}
            >
              <span className="pill-glide" style={demoGlide.style} aria-hidden="true" />
              <span className="demo-tag">Demo</span>
              <button
                type="button"
                className={role === 'student' ? 'active' : ''}
                aria-pressed={role === 'student'}
                data-pill-active={role === 'student' ? 'true' : 'false'}
                disabled={switching !== null}
                onClick={() => void chooseDemo('student')}
              >
                {switching === 'student' ? 'Switching…' : 'Student'}
              </button>
              <button
                type="button"
                className={role === 'agent' ? 'active' : ''}
                aria-pressed={role === 'agent'}
                data-pill-active={role === 'agent' ? 'true' : 'false'}
                disabled={switching !== null}
                onClick={() => void chooseDemo('agent')}
              >
                {switching === 'agent' ? 'Switching…' : 'Agent'}
              </button>
            </div>
          )}
          {mode === 'neon' && !user && (
            <button
              type="button"
              className="btn btn-small btn-primary"
              onClick={() => navigate('/login')}
            >
              Sign in
            </button>
          )}
          {mode !== 'setup' && user && (
            <>
              <button
                type="button"
                className="header-link"
                onClick={handleWorkspace}
              >
                {role === 'agent'
                  ? 'Agent workspace'
                  : role === 'student'
                    ? 'My requests'
                    : 'Get started'}
              </button>
              {mode === 'neon' && (
                <button type="button" className="nav-link signout-link" onClick={() => void neonAuthClient?.signOut().then(() => { clearNeonAccessToken(); return refreshSession() }).then(() => navigate('/'))}>
                  Sign out
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  )
}

/* ----------------------------------------------------------------- footer */

export function Footer() {
  const { session, profile, path, navigate, switchDemo, toast } = useApp()
  const role = profile?.role ?? null
  const [rawPathname] = path.split('?')
  const pathname = rawPathname.length > 1 && rawPathname.endsWith('/')
    ? rawPathname.slice(0, -1)
    : rawPathname
  const isAuthPage = pathname === '/login' || pathname === '/signup'

  async function openAgent() {
    if (session?.mode === 'local') {
      if (role === 'agent') {
        navigate('/agent')
        return
      }
      try {
        await switchDemo('agent')
        navigate('/agent')
      } catch (error) {
        toast(errorMessage(error), 'error')
      }
      return
    }
    if (role === 'agent') {
      navigate('/agent')
      return
    }
    if (role === 'student') {
      toast(
        'You are signed in as a student. Sign out, then sign in with an agent account to list a home.',
        'info',
      )
      return
    }
    navigate('/signup?role=agent')
  }

  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <Brand onClick={() => navigate('/')} />
          <p>
            Student homes near NUST, listed by local agents. Search, enquire,
            book a spot or plan a viewing.
          </p>
        </div>
        {!isAuthPage && (
                  <div className="footer-col">
                    <h3>Explore</h3>
                    <button type="button" onClick={() => navigate('/')}>
                      Find a home
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(role === 'admin' ? '/admin' : role === 'agent' ? '/agent' : '/dashboard')}
                    >
                      {role === 'admin'
                        ? 'Administration'
                        : role === 'agent'
                        ? 'Agent workspace'
                        : role === 'student'
                          ? 'My requests'
                          : 'My account'}
                    </button>
                    <button type="button" onClick={() => void openAgent()}>
                      List a property
                    </button>
                    {(!session?.user || session?.mode === 'local') && (
                      <>
                        <button type="button" onClick={() => navigate('/login')}>
                          Sign in
                        </button>
                        <button type="button" onClick={() => navigate('/signup')}>
                          Create account
                        </button>
                      </>
                    )}
                    <button type="button" onClick={() => navigate('/privacy')}>
                      Privacy Notice
                    </button>
                    <button type="button" onClick={() => navigate('/terms')}>
                      Terms of Use
                    </button>
                  </div>
        )}
        <div className="footer-col footer-pay">
          <h3>Payments stay with your agent</h3>
          <p>
            CampusKey does not take rent, deposits or booking fees. Pay your
            agent directly and ask for a receipt.
          </p>
        </div>
      </div>
      <div className="container footer-bottom">
        <span>© {new Date().getFullYear()} CampusKey</span>
        <span>
          Built for students near NUST
          {session?.mode === 'local' ? ' · Local preview with demo data' : ''}
        </span>
      </div>
    </footer>
  )
}

/* ------------------------------------------------------------ small parts */

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`status-badge tone-${statusTone(status)}`}>
      {statusLabel(status)}
    </span>
  )
}

export function TypePill({ type }: { type: string }) {
  const label =
    type === 'booking' ? 'Booking' : type === 'viewing' ? 'Viewing' : 'Enquiry'
  return <span className={`type-pill type-${type}`}>{label}</span>
}

export function PageLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="page-loader" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}

export function Redirect({ to }: { to: string }) {
  const { navigate } = useApp()
  useEffect(() => {
    navigate(to, { replace: true })
  }, [navigate, to])
  return <PageLoader label="Taking you to the right place…" />
}

export function EmptyState({
  icon,
  title,
  children,
}: {
  icon?: ReactNode
  title: string
  children?: ReactNode
}) {
  return (
    <div className="empty-state">
      {icon && <div className="empty-icon">{icon}</div>}
      <h3>{title}</h3>
      <div className="empty-text">{children}</div>
    </div>
  )
}

export function ListingSkeleton() {
  return (
    <div className="listing-card skeleton-card" aria-hidden="true">
      <div className="skeleton skeleton-media" />
      <div className="card-body">
        <div className="skeleton skeleton-line short" />
        <div className="skeleton skeleton-line" />
        <div className="skeleton skeleton-line medium" />
        <div className="skeleton skeleton-line short" />
      </div>
    </div>
  )
}

/* ------------------------------------------------------------ listing card */

export function ListingCard({
  listing,
  index = 0,
}: {
  listing: Listing
  index?: number
}) {
  const { navigate } = useApp()
  const [imageFailed, setImageFailed] = useState(false)
  const href = `/listings/${listing.id}`
  const showImage = Boolean(listing.imageUrl) && !imageFailed
  const full = listing.roomsAvailable < 1

  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    )
      return
    event.preventDefault()
    navigate(href)
  }

  return (
    <article
      className={`listing-card${full ? ' is-full' : ''}`}
      style={{ animationDelay: `${Math.min(index, 8) * 55}ms` }}
    >
      <a className="card-media" href={href} onClick={open} tabIndex={-1}>
        {showImage ? (
          <img
            src={listing.imageUrl ?? undefined}
            alt={`${listing.title} in ${listing.area}`}
            loading="lazy"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <div className="image-placeholder">
            <IconBed size={34} />
            <span>Photo coming soon</span>
          </div>
        )}
        <span className={`spot-badge${full ? ' full' : ''}`}>
          {spotsLabel(listing.roomsAvailable)}
        </span>
      </a>
      <div className="card-body">
        <div className="card-meta">
          <span className="meta-area">
            <IconPin size={14} /> {listing.area}
          </span>
          <span className="meta-distance">
            {Number(listing.distanceKm.toFixed(1))} km to NUST
          </span>
        </div>
        <h3>
          <a href={href} onClick={open}>
            {listing.title}
          </a>
        </h3>
        <div className="card-bottom">
          <span className="room-kind">
            <IconBed size={15} /> {listing.roomType}
          </span>
          <span className="card-price">
            <strong>{money(listing.priceUsd)}</strong>
            <span>/ month</span>
          </span>
        </div>
        <div className="card-costs">
          <span>Deposit {money(listing.depositUsd)}</span>
          <span>Agent fee {money(listing.agentFeeUsd)}</span>
        </div>
        <div className="card-foot">
          <span className="agent-line">by {listing.agent.agencyName}</span>
          <a className="card-link" href={href} onClick={open}>
            View home <IconArrow size={15} />
          </a>
        </div>
      </div>
    </article>
  )
}

/* ------------------------------------------------------------------ modal */

export function Modal({
  title,
  eyebrow,
  onClose,
  children,
  size = 'md',
  preventClose = false,
}: {
  title: string
  eyebrow?: string
  onClose: () => void
  children: ReactNode
  size?: 'sm' | 'md' | 'lg'
  preventClose?: boolean
}) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panelRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !preventClose) onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose, preventClose])

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !preventClose) onClose()
      }}
    >
      <div
        ref={panelRef}
        className={`modal-panel modal-${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="modal-head">
          <div>
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
            <h2 id={titleId}>{title}</h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close dialog"
            onClick={onClose}
            disabled={preventClose}
          >
            <IconClose size={20} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

/* ----------------------------------------------------------- profile form */

export type ProfileValues = {
  fullName: string
  phone: string
  dateOfBirth?: string
  agencyName?: string
  paymentDetails?: string
  marketingOptIn?: boolean
}

export function ProfileForm({
  role,
  initial,
  defaultMarketingOptIn = false,
  defaultPhone = '',
  submitLabel,
  onSubmit,
  onCancel,
}: {
  role: Role
  initial?: Profile | null
  defaultMarketingOptIn?: boolean
  defaultPhone?: string
  submitLabel: string
  onSubmit: (values: ProfileValues) => Promise<void>
  onCancel?: () => void
}) {
  const prefix = useId()
  const [fullName, setFullName] = useState(initial?.fullName ?? '')
  const [phone, setPhone] = useState(initial?.phone ?? defaultPhone)
  const [dateOfBirth, setDateOfBirth] = useState(initial?.dateOfBirth ?? '')
  const [agencyName, setAgencyName] = useState(initial?.agencyName ?? '')
  const [paymentDetails, setPaymentDetails] = useState(
    initial?.paymentDetails ?? '',
  )
  const [marketingOptIn, setMarketingOptIn] = useState(
    initial?.marketingOptIn ?? defaultMarketingOptIn,
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await onSubmit({
        fullName: fullName.trim(),
        phone: phone.trim(),
        ...(role === 'agent'
          ? {
              agencyName: agencyName.trim(),
              paymentDetails: paymentDetails.trim(),
            }
          : { dateOfBirth }),
        marketingOptIn,
      })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const isAgent = role === 'agent'
  const currentYear = Number(localToday().slice(0, 4))
  const dobMinDate = `${currentYear - 80}-01-01`
  const dobDefaultDate = `${currentYear - 22}-01-01`

  return (
    <form className="profile-form" onSubmit={submit}>
      <div className="form-row two">
        <div className="field">
          <label htmlFor={`${prefix}-name`}>
            {isAgent ? 'Contact person' : 'Full name'}
          </label>
          <input
            id={`${prefix}-name`}
            type="text"
            required
            minLength={2}
            maxLength={80}
            autoComplete="name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            placeholder={isAgent ? 'e.g. Nomsa Dube' : 'e.g. Tariro Moyo'}
            disabled={busy}
          />
        </div>
        <div className="field">
          <label htmlFor={`${prefix}-phone`}>Phone / WhatsApp</label>
          <input
            id={`${prefix}-phone`}
            type="tel"
            required
            minLength={7}
            maxLength={20}
            autoComplete="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="e.g. +263 77 000 0100"
            disabled={busy}
          />
          {!isAgent && <span className="field-hint">Agents you contact can see this number to respond to your request.</span>}
        </div>
      </div>

      {!isAgent && (
        <div className="field">
          <label htmlFor={`${prefix}-dob`}>Date of birth</label>
          <WheelDatePicker
            id={`${prefix}-dob`}
            value={dateOfBirth}
            onChange={setDateOfBirth}
            minDate={dobMinDate}
            maxDate={localToday()}
            defaultDate={dobDefaultDate}
            placeholder="Choose date of birth"
            clearable
            disabled={busy}
          />
          <span className="field-hint">Optional. Agents do not see this.</span>
        </div>
      )}

      {isAgent && (
        <>
          <div className="field">
            <label htmlFor={`${prefix}-agency`}>Agency or property name</label>
            <input
              id={`${prefix}-agency`}
              type="text"
              required
              minLength={2}
              maxLength={80}
              autoComplete="organization"
              value={agencyName}
              onChange={(event) => setAgencyName(event.target.value)}
              placeholder="e.g. Kuhle Student Living"
              disabled={busy}
            />
            <span className="field-hint">
              This name shows on your listings.
            </span>
          </div>
          <div className="field">
            <label htmlFor={`${prefix}-payment`}>Payment details for students</label>
            <textarea
              id={`${prefix}-payment`}
              required
              minLength={10}
              maxLength={700}
              rows={4}
              value={paymentDetails}
              onChange={(event) => setPaymentDetails(event.target.value)}
              placeholder={
                'EcoCash: 077 000 0100 (Agency name)\nBank transfer: Bank, account number\nCash: pay at the office and ask for a receipt.'
              }
              disabled={busy}
            />
            <span className="field-hint">
              Students see this only after you confirm their booking. Tell them
              how to pay you directly, and always give a receipt.
            </span>
          </div>
        </>
      )}

      <label className="check-field consent-check profile-marketing">
        <input
          type="checkbox"
          checked={marketingOptIn}
          onChange={(event) => setMarketingOptIn(event.target.checked)}
          disabled={busy}
        />
        <span>
          Send me CampusKey updates by email, SMS or WhatsApp. Optional. You can
          opt out at any time.
        </span>
      </label>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="form-actions">
        {onCancel && (
          <button
            type="button"
            className="btn btn-quiet"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </button>
      </div>
    </form>
  )
}
