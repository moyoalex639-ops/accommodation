import { getNeonAccessToken } from './neon-auth'

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (typeof init.body === 'string' && !headers.has('Content-Type'))
    headers.set('Content-Type', 'application/json')
  const token = await getNeonAccessToken().catch(() => null)
  if (token && !headers.has('Authorization'))
    headers.set('Authorization', `Bearer ${token}`)
  let response: Response
  try {
    response = await fetch(url, { ...init, headers })
  } catch {
    throw new ApiError(
      'Could not reach CampusKey. Check your connection and try again.',
      0,
    )
  }
  const body = (await response.json().catch(() => null)) as
    | (T & { error?: string })
    | null
  if (!response.ok)
    throw new ApiError(
      body?.error || 'The request failed. Please try again.',
      response.status,
    )
  if (body === null)
    throw new ApiError('The server sent an empty reply. Please try again.', response.status)
  return body
}

export function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Something went wrong. Please try again.'
}

export const money = (amount: number): string =>
  `$${amount.toLocaleString('en-US')}`

export function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function formatViewing(date: string, time: string): string {
  const day = new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
  return `${day} at ${time}`
}

export function localToday(): string {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

export function localDatePlus(days: number): string {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  local.setDate(local.getDate() + days)
  return local.toISOString().slice(0, 10)
}

export function initials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'CK'
  )
}

export function spotsLabel(spots: number): string {
  if (spots <= 0) return 'Fully booked'
  if (spots === 1) return '1 spot left'
  return `${spots} spots left`
}

export const VIEWING_TIMES = [
  '08:00',
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
]

export function requestTypeLabel(type: string): string {
  if (type === 'booking') return 'Booking'
  if (type === 'viewing') return 'Viewing'
  return 'Enquiry'
}

export function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    new: 'New',
    pending: 'Pending',
    confirmed: 'Confirmed',
    replied: 'Replied',
    closed: 'Closed',
    declined: 'Declined',
    cancelled: 'Cancelled',
    completed: 'Completed',
  }
  return labels[status] ?? status
}

export function statusTone(
  status: string,
): 'info' | 'warm' | 'positive' | 'danger' | 'neutral' {
  if (status === 'confirmed' || status === 'completed') return 'positive'
  if (status === 'pending') return 'warm'
  if (status === 'new' || status === 'replied') return 'info'
  if (status === 'declined') return 'danger'
  return 'neutral'
}
