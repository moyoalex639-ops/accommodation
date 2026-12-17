import { imageUrlFor } from '../shared/images'
import type {
  AccommodationRequest,
  AgentContact,
  Listing,
  Profile,
  RequestStatus,
  RequestType,
  Role,
  RoomType,
} from '../shared/types'

export type DbRow = Record<string, unknown>
export type QueryResult<T = DbRow> = { rows: T[]; rowCount?: number }
export type DbClient = {
  query<T = DbRow>(text: string, params?: unknown[]): Promise<QueryResult<T>>
  release(): void
}
export type DbPool = {
  query<T = DbRow>(text: string, params?: unknown[]): Promise<QueryResult<T>>
  connect(): Promise<DbClient>
  end?(): Promise<void>
}

const schema = [
  `CREATE TABLE IF NOT EXISTS profiles (
    sub TEXT PRIMARY KEY,
    auth_email TEXT,
    role TEXT NOT NULL,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    date_of_birth TEXT,
    agency_name TEXT,
    payment_details TEXT,
    marketing_opt_in INTEGER NOT NULL DEFAULT 0,
    marketing_updated_at BIGINT,
    terms_accepted_at BIGINT,
    privacy_accepted_at BIGINT,
    age_confirmed_at BIGINT,
    cross_border_consent_at BIGINT,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS listings (
    id TEXT PRIMARY KEY,
    agent_sub TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    area TEXT NOT NULL,
    address TEXT NOT NULL,
    distance_km DOUBLE PRECISION NOT NULL,
    room_type TEXT NOT NULL,
    price_usd INTEGER NOT NULL,
    deposit_usd INTEGER NOT NULL DEFAULT 0,
    agent_fee_usd INTEGER NOT NULL DEFAULT 0,
    rooms_available INTEGER NOT NULL,
    amenities TEXT NOT NULL DEFAULT '[]',
    image_key TEXT,
    attachment_keys TEXT NOT NULL DEFAULT '[]',
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS listings_agent_created ON listings(agent_sub, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS listings_available ON listings(rooms_available, price_usd)`,
  `CREATE TABLE IF NOT EXISTS requests (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    status TEXT NOT NULL,
    listing_id TEXT NOT NULL,
    listing_title TEXT NOT NULL,
    listing_area TEXT NOT NULL,
    listing_price_usd INTEGER NOT NULL,
    listing_deposit_usd INTEGER NOT NULL DEFAULT 0,
    listing_agent_fee_usd INTEGER NOT NULL DEFAULT 0,
    agent_sub TEXT NOT NULL,
    student_sub TEXT NOT NULL,
    student_name TEXT NOT NULL,
    student_phone TEXT NOT NULL,
    student_email TEXT,
    message TEXT NOT NULL DEFAULT '',
    viewing_date TEXT,
    viewing_time TEXT,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS requests_student_created ON requests(student_sub, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS requests_agent_created ON requests(agent_sub, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS requests_listing ON requests(listing_id)`,
  `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS blocked_accounts (
    sub_hash TEXT PRIMARY KEY,
    deleted_at BIGINT NOT NULL
  )`,
]

async function addMissingColumns(
  db: DbPool,
  table: string,
  additions: [string, string][],
): Promise<void> {
  const { rows } = await db.query<{ column_name: string }>(
    `SELECT column_name FROM information_schema.columns WHERE table_name = $1 AND table_schema = 'public'`,
    [table],
  )
  const existing = new Set(rows.map((column) => column.column_name))
  for (const [name, type] of additions) {
    if (existing.has(name)) continue
    try {
      await db.query(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`)
    } catch (error) {
      if (!String(error).toLowerCase().includes('duplicate')) throw error
    }
  }
}

const ready = new WeakMap<DbPool, Promise<void>>()
const readyKeys = new Set<string>()
/** `key` identifies a database across requests when pools are created per request. */
export function ensureSchema(db: DbPool, key?: string): Promise<void> {
  if (key && readyKeys.has(key)) return Promise.resolve()
  let pending = ready.get(db)
  if (!pending) {
    pending = (async () => {
      for (const sql of schema) {
        await db.query(sql)
      }
      await addMissingColumns(db, 'profiles', [
        ['auth_email', 'TEXT'],
        ['date_of_birth', 'TEXT'],
        ['marketing_opt_in', 'INTEGER NOT NULL DEFAULT 0'],
        ['marketing_updated_at', 'BIGINT'],
        ['terms_accepted_at', 'BIGINT'],
        ['privacy_accepted_at', 'BIGINT'],
        ['age_confirmed_at', 'BIGINT'],
        ['cross_border_consent_at', 'BIGINT'],
      ])
      await addMissingColumns(db, 'listings', [
        ['attachment_keys', "TEXT NOT NULL DEFAULT '[]'"],
        ['deposit_usd', 'INTEGER NOT NULL DEFAULT 0'],
        ['agent_fee_usd', 'INTEGER NOT NULL DEFAULT 0'],
      ])
      await addMissingColumns(db, 'requests', [
        ['listing_deposit_usd', 'INTEGER NOT NULL DEFAULT 0'],
        ['listing_agent_fee_usd', 'INTEGER NOT NULL DEFAULT 0'],
      ])
      if (key) readyKeys.add(key)
    })().catch((error) => {
      ready.delete(db)
      throw error
    })
    ready.set(db, pending)
  }
  return pending
}

export type ProfileRow = {
  sub: string
  auth_email?: string | null
  role: Role
  full_name: string
  phone: string
  date_of_birth: string | null
  agency_name: string | null
  payment_details: string | null
  marketing_opt_in: number | null
  marketing_updated_at: number | null
  terms_accepted_at: number | null
  privacy_accepted_at: number | null
  age_confirmed_at: number | null
  cross_border_consent_at: number | null
  created_at: number
  updated_at: number
}

export const mapProfile = (row: ProfileRow): Profile => ({
  role: row.role,
  fullName: row.full_name,
  phone: row.phone,
  dateOfBirth: row.date_of_birth ?? null,
  agencyName: row.agency_name,
  paymentDetails: row.payment_details,
  marketingOptIn: Boolean(row.marketing_opt_in),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

export async function getProfile(
  db: DbPool,
  sub: string,
): Promise<Profile | null> {
  const { rows } = await db.query<ProfileRow>(
    'SELECT * FROM profiles WHERE sub = $1',
    [sub],
  )
  return rows[0] ? mapProfile(rows[0]) : null
}

export type ListingRow = {
  id: string
  agent_sub: string
  title: string
  description: string
  area: string
  address: string
  distance_km: number
  room_type: RoomType
  price_usd: number
  deposit_usd: number
  agent_fee_usd: number
  rooms_available: number
  amenities: string
  image_key: string | null
  attachment_keys: string | null
  created_at: number
  updated_at: number
  agency_name: string
  agent_contact: string
  agent_phone: string
}

export const LISTING_COLUMNS = `
  l.id, l.agent_sub, l.title, l.description, l.area, l.address,
  l.distance_km, l.room_type, l.price_usd, l.deposit_usd, l.agent_fee_usd,
  l.rooms_available, l.amenities, l.image_key, l.attachment_keys, l.created_at, l.updated_at,
  p.agency_name, p.full_name AS agent_contact, p.phone AS agent_phone
`

export const LISTING_FROM = `
  FROM listings l
  JOIN profiles p ON p.sub = l.agent_sub
`

export function parseAmenities(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw)
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

export const mapListing = (row: ListingRow): Listing => ({
  id: row.id,
  title: row.title,
  description: row.description,
  area: row.area,
  address: row.address,
  distanceKm: row.distance_km,
  roomType: row.room_type,
  priceUsd: row.price_usd,
  depositUsd: row.deposit_usd ?? 0,
  agentFeeUsd: row.agent_fee_usd ?? 0,
  roomsAvailable: row.rooms_available,
  amenities: parseAmenities(row.amenities),
  imageKey: row.image_key,
  imageUrl: imageUrlFor(row.image_key),
  attachmentKeys: parseAmenities(row.attachment_keys ?? '[]'),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  agent: {
    agencyName: row.agency_name,
    contactName: row.agent_contact,
    phone: row.agent_phone,
  },
})

export type RequestRow = {
  id: string
  type: RequestType
  status: RequestStatus
  listing_id: string
  listing_title: string
  listing_area: string
  listing_price_usd: number
  listing_deposit_usd: number
  listing_agent_fee_usd: number
  agent_sub: string
  student_sub: string
  student_name: string
  student_phone: string
  student_email: string | null
  message: string
  viewing_date: string | null
  viewing_time: string | null
  created_at: number
  updated_at: number
  agency_name: string
  agent_contact: string
  agent_phone: string
  agent_payment: string | null
  listing_exists: number
  current_image_key: string | null
}

export const REQUEST_SELECT = `
  SELECT r.*, p.agency_name, p.full_name AS agent_contact, p.phone AS agent_phone,
    p.payment_details AS agent_payment,
    CASE WHEN l.id IS NOT NULL THEN 1 ELSE 0 END AS listing_exists,
    CASE WHEN l.id IS NOT NULL THEN l.image_key ELSE NULL END AS current_image_key
  FROM requests r
  JOIN profiles p ON p.sub = r.agent_sub
  LEFT JOIN listings l ON l.id = r.listing_id
`

export const mapRequest = (row: RequestRow): AccommodationRequest => {
  const agent: AgentContact = {
    agencyName: row.agency_name,
    contactName: row.agent_contact,
    phone: row.agent_phone,
  }
  if (row.type === 'booking' && row.status === 'confirmed')
    agent.paymentDetails = row.agent_payment ?? null
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    listingId: row.listing_id,
    listingTitle: row.listing_title,
    listingArea: row.listing_area,
    listingPriceUsd: row.listing_price_usd,
    listingDepositUsd: row.listing_deposit_usd ?? 0,
    listingAgentFeeUsd: row.listing_agent_fee_usd ?? 0,
    listingImageUrl: imageUrlFor(row.current_image_key),
    listingExists: Boolean(row.listing_exists),
    message: row.message,
    viewingDate: row.viewing_date,
    viewingTime: row.viewing_time,
    studentName: row.student_name,
    studentPhone: row.student_phone,
    studentEmail: row.student_email,
    agent,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}
