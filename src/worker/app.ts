import type { AuthUser } from './auth'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import {
  appOrigin,
  currentUser,
  DEMO_COOKIE,
  isLocalPreview,
  isConfiguredAdmin,
  type Env,
} from './auth'
import {
  ensureSchema,
  getProfile,
  LISTING_COLUMNS,
  LISTING_FROM,
  mapListing,
  mapProfile,
  mapRequest,
  REQUEST_SELECT,
  type DbPool,
  type ListingRow,
  type ProfileRow,
  type RequestRow,
} from './db'
import { Pool } from '@neondatabase/serverless'

/**
 * Workers cannot reuse I/O objects (sockets) across requests, so a Neon Pool is
 * created for each request and closed afterwards instead of being cached.
 */
function createDbPool(env: Env): DbPool | null {
  if (env.DB) return env.DB
  if (!env.DATABASE_URL) return null
  return new Pool({ connectionString: env.DATABASE_URL }) as unknown as DbPool
}
import { ensureDemoData } from './seed'
import { imageUrlFor, UPLOAD_KEY_RE } from '../shared/images'
import {
  isRoomType,
  type RequestStatus,
  type RequestType,
  type Role,
  type Session,
} from '../shared/types'

type AppContext = {
  Bindings: Env
  Variables: { user: AuthUser; db: DbPool; pool: DbPool | null }
}
type Authenticate = (request: Request, env: Env) => Promise<AuthUser | null>

const MAX_IMAGE_BYTES = 3 * 1024 * 1024
const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}
const IMAGE_CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}
const PHONE_RE = /^[0-9+()\-\s]+$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^(0[89]|1[0-8]):00$/
const REQUEST_TYPES: RequestType[] = ['enquiry', 'booking', 'viewing']

function isSameOriginRequest(request: Request, origin: string): boolean {
  const header = request.headers.get('Origin')
  if (header && header !== 'null') return header === origin
  return request.headers.get('Sec-Fetch-Site') === 'same-origin'
}
async function accountBlockKey(sub: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sub))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
function storedAttachmentKeys(raw: string | null | undefined): string[] {
  try {
    const parsed: unknown = JSON.parse(raw || '[]')
    return Array.isArray(parsed)
      ? parsed.filter((key): key is string => typeof key === 'string' && UPLOAD_KEY_RE.test(key))
      : []
  } catch {
    return []
  }
}
const SORTS: Record<string, string> = {
  newest: 'l.created_at DESC, l.id DESC',
  price_asc: 'l.price_usd ASC, l.created_at DESC',
  price_desc: 'l.price_usd DESC, l.created_at DESC',
  distance: 'l.distance_km ASC, l.created_at DESC',
}

class InputError extends Error {}

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function assertKeys(body: Record<string, unknown>, allowed: string[]) {
  const extra = Object.keys(body).find((key) => !allowed.includes(key))
  if (extra) throw new InputError(`Unexpected field: ${extra}.`)
}

function text(
  value: unknown,
  label: string,
  min: number,
  max: number,
): string {
  if (typeof value !== 'string')
    throw new InputError(`${label} is required.`)
  const clean = value.trim()
  if (clean.length < min || clean.length > max)
    throw new InputError(
      `${label} must be between ${min} and ${max} characters.`,
    )
  return clean
}

function optionalText(
  value: unknown,
  label: string,
  max: number,
): string {
  if (value === undefined || value === null || value === '') return ''
  if (typeof value !== 'string') throw new InputError(`${label} must be text.`)
  const clean = value.trim()
  if (clean.length > max)
    throw new InputError(`${label} must be ${max} characters or fewer.`)
  return clean
}

function integerValue(
  value: unknown,
  label: string,
  min: number,
  max: number,
): number {
  if (typeof value !== 'number' || !Number.isInteger(value))
    throw new InputError(`${label} must be a whole number.`)
  if (value < min || value > max)
    throw new InputError(`${label} must be between ${min} and ${max}.`)
  return value
}

function numberValue(
  value: unknown,
  label: string,
  min: number,
  max: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value))
    throw new InputError(`${label} must be a number.`)
  if (value < min || value > max)
    throw new InputError(`${label} must be between ${min} and ${max}.`)
  return value
}

function phoneValue(value: unknown, label: string): string {
  const phone = text(value, label, 7, 20)
  if (!PHONE_RE.test(phone) || phone.replace(/\D/g, '').length < 7)
    throw new InputError(
      `${label} must be a valid phone number with at least 7 digits.`,
    )
  return phone
}

function roleValue(value: unknown): Role {
  if (value !== 'student' && value !== 'agent')
    throw new InputError('Choose whether you are a student or an agent.')
  return value
}

function requestTypeValue(value: unknown): RequestType {
  if (!REQUEST_TYPES.includes(value as RequestType))
    throw new InputError('Choose enquiry, booking or viewing.')
  return value as RequestType
}

function dateValue(value: unknown): string {
  const date = text(value, 'Viewing date', 10, 10)
  if (!DATE_RE.test(date))
    throw new InputError('Choose a valid viewing date.')
  const parsed = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date)
    throw new InputError('Choose a valid viewing date.')
  if (date < new Date().toISOString().slice(0, 10))
    throw new InputError('Choose today or a later date for the viewing.')
  return date
}

function dateOfBirthValue(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null
  const date = text(value, 'Date of birth', 10, 10)
  if (!DATE_RE.test(date))
    throw new InputError('Choose a valid date of birth.')
  const parsed = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date)
    throw new InputError('Choose a valid date of birth.')
  if (date < '1900-01-01' || date > new Date().toISOString().slice(0, 10))
    throw new InputError('Choose a valid date of birth.')
  return date
}

function timeValue(value: unknown): string {
  if (typeof value !== 'string' || !TIME_RE.test(value))
    throw new InputError(
      'Choose a viewing time between 08:00 and 18:00, on the hour.',
    )
  return value
}

function imageKeyValue(value: unknown): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null || value === '') return null
  if (typeof value !== 'string')
    throw new InputError('Photo key is not valid.')
  if (UPLOAD_KEY_RE.test(value)) return value
  throw new InputError('Photo key is not valid.')
}

type ListingFields = {
  title: string
  description: string
  area: string
  address: string
  distanceKm: number
  roomType: string
  priceUsd: number
  depositUsd: number
  agentFeeUsd: number
  roomsAvailable: number
  amenities: string
  imageKey?: string | null
  attachmentKeys: string[] | undefined
}

function parseListingInput(body: unknown): ListingFields {
  if (!isObject(body)) throw new InputError('Send a valid listing.')
  assertKeys(body, [
    'title',
    'description',
    'area',
    'address',
    'distanceKm',
    'roomType',
    'priceUsd',
    'depositUsd',
    'agentFeeUsd',
    'roomsAvailable',
    'amenities',
    'imageKey',
    'attachmentKeys',
  ])
  const distance = numberValue(body.distanceKm, 'Distance to NUST', 0.1, 50)
  if (!isRoomType(body.roomType)) throw new InputError('Choose a valid room type.')
  if (!Array.isArray(body.amenities) || body.amenities.length > 12)
    throw new InputError('Choose up to 12 amenities.')
  const amenities = [
    ...new Set(
      body.amenities.map((item) => {
        if (typeof item !== 'string' || !item.trim() || item.trim().length > 30)
          throw new InputError('Each amenity must be between 1 and 30 characters.')
        return item.trim()
      }),
    ),
  ]
  const imageKey = imageKeyValue(body.imageKey)
  return {
    title: text(body.title, 'Title', 5, 100),
    description: text(body.description, 'Description', 20, 2500),
    area: text(body.area, 'Area', 2, 60),
    address: text(body.address, 'Address', 3, 160),
    distanceKm: Math.round(distance * 10) / 10,
    roomType: body.roomType,
    priceUsd: integerValue(body.priceUsd, 'Monthly rent', 20, 5000),
    depositUsd: integerValue(body.depositUsd, 'Deposit', 0, 20000),
    agentFeeUsd: integerValue(body.agentFeeUsd, 'Agent fee', 0, 5000),
    roomsAvailable: integerValue(body.roomsAvailable, 'Spots available', 0, 100),
    amenities: JSON.stringify(amenities),
    imageKey,
    attachmentKeys: (() => {
      if (body.attachmentKeys === undefined) return undefined
      const maxAdditional = imageKey ? 4 : 5
      if (!Array.isArray(body.attachmentKeys) || body.attachmentKeys.length > maxAdditional)
        throw new InputError(`Choose up to ${maxAdditional} additional photos.`)
      const keys = body.attachmentKeys.map((key) => {
        if (typeof key !== 'string' || !UPLOAD_KEY_RE.test(key))
          throw new InputError('An additional photo is not valid.')
        return key
      })
      if (new Set(keys).size !== keys.length) throw new InputError('A photo was selected more than once.')
      return keys
    })(),
  }
}

function hasImageSignature(bytes: Uint8Array, ext: string): boolean {
  if (ext === 'jpg')
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  if (ext === 'png')
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    )
  if (ext === 'webp')
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    )
  return false
}

/** Tests can inject identities; production authenticates Neon Auth JWTs. */
export function createApp(authenticate: Authenticate = currentUser) {
  const app = new Hono<AppContext>()

  app.get('/api/health', (c) => c.json({ ok: true }))

  app.use('/api/*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store')
    const pool = createDbPool(c.env)
    c.set('pool', pool)
    try {
      await next()
    } finally {
      if (pool && !c.env.DB) {
        const closing = Promise.resolve(pool.end?.()).catch(() => undefined)
        try {
          c.executionCtx.waitUntil(closing)
        } catch {
          // No execution context (tests); the pool closes on its own.
        }
      }
    }
  })

  app.use(
    '/api/*',
    bodyLimit({
      maxSize: 4 * 1024 * 1024,
      onError: (c) => c.json({ error: 'Request is too large.' }, 413),
    }),
  )

  async function prepareDatabase(c: {
    env: Env
    req: { raw: Request }
    get: (key: 'pool') => DbPool | null
  }): Promise<DbPool | null> {
    const db = c.get('pool')
    if (!db) return null
    await ensureSchema(db, c.env.DB ? undefined : c.env.DATABASE_URL)
    if (isLocalPreview(c.req.raw, c.env)) await ensureDemoData(db)
    return db
  }

  // Every private route authenticates, checks origin on writes, and scopes data
  // by the authenticated user's `sub`.
  app.use('/api/*', async (c, next) => {
    const path = c.req.path
    const isPrivate =
      path === '/api/profile' ||
      path === '/api/consent' ||
      path === '/api/requests' ||
      path.startsWith('/api/requests/') ||
      path.startsWith('/api/agent/') ||
      path.startsWith('/api/admin/')
    if (!isPrivate) return next()

    const user = await authenticate(c.req.raw, c.env)
    if (!user) return c.json({ error: 'Sign in required.' }, 401)
    if (!['GET', 'HEAD'].includes(c.req.method)) {
      const origin = appOrigin(c.req.raw, c.env)
      if (!origin || !isSameOriginRequest(c.req.raw, origin))
        return c.json({ error: 'Cross-origin request refused.' }, 403)
    }
    const db = await prepareDatabase(c)
    if (!db)
      return c.json(
        { error: 'This app is still being set up. Please try again later.' },
        503,
      )
    if (isConfiguredAdmin(user, c.env)) {
      const now = Date.now()
      await db.query(
        `INSERT INTO profiles (sub, auth_email, role, full_name, phone, created_at, updated_at)
         VALUES ($1, $2, 'admin', $3, '', $4, $5)
         ON CONFLICT (sub) DO UPDATE SET role = 'admin', auth_email = EXCLUDED.auth_email`,
        [user.sub, user.email?.trim().toLowerCase() || null, user.name?.trim() || 'CampusKey administrator', now, now],
      )
    }
    const blockKey = await accountBlockKey(user.sub)
    const blocked = await db.query('SELECT 1 FROM blocked_accounts WHERE sub_hash = $1', [blockKey])
    if (blocked.rows.length) return c.json({ error: 'This CampusKey account has been removed.' }, 410)
    c.set('user', user)
    c.set('db', db)
    await next()
  })

  async function jsonBody(c: {
    req: { json: () => Promise<unknown> }
  }): Promise<Record<string, unknown>> {
    const body: unknown = await c.req.json().catch(() => null)
    if (!isObject(body)) throw new InputError('Send a valid JSON object.')
    return body
  }

  async function fetchRequest(
    db: DbPool,
    id: string,
  ): Promise<RequestRow | null> {
    const { rows } = await db.query<RequestRow>(
      `${REQUEST_SELECT} WHERE r.id = $1`,
      [id],
    )
    return (rows[0] as RequestRow) ?? null
  }

  // ---------------------------------------------------------------- session

  app.get('/api/session', async (c) => {
    const user = await authenticate(c.req.raw, c.env)
    let database = false
    let profile = null
    if (c.get('pool')) {
      const db = await prepareDatabase(c)
      database = Boolean(db)
      if (db && user) {
        profile = await getProfile(db, user.sub)
        if (!profile && isConfiguredAdmin(user, c.env)) {
          const now = Date.now()
          await db.query(
            `INSERT INTO profiles (sub, auth_email, role, full_name, phone, created_at, updated_at)
             VALUES ($1, $2, 'admin', $3, '', $4, $5)
             ON CONFLICT (sub) DO UPDATE SET role = 'admin', auth_email = EXCLUDED.auth_email`,
            [user.sub, user.email?.trim().toLowerCase() || null, user.name?.trim() || 'CampusKey administrator', now, now],
          )
          profile = await getProfile(db, user.sub)
        }
      }
    }
    const session: Session = {
      user,
      mode: isLocalPreview(c.req.raw, c.env)
        ? 'local'
        : c.env.NEON_AUTH_JWKS_URL
          ? 'neon'
          : 'setup',
      database,
      profile,
    }
    return c.json(session)
  })

  // Local previews can switch between two demo identities. This route does
  // nothing on hosted origins.
  app.post('/api/demo/identity', async (c) => {
    if (!isLocalPreview(c.req.raw, c.env))
      return c.json({ error: 'Not available.' }, 404)
    const origin = appOrigin(c.req.raw, c.env)
    if (!origin || !isSameOriginRequest(c.req.raw, origin))
      return c.json({ error: 'Cross-origin request refused.' }, 403)
    const body = await jsonBody(c)
    assertKeys(body, ['identity'])
    if (body.identity !== 'student' && body.identity !== 'agent')
      throw new InputError('Choose a demo identity.')
    const secure = new URL(c.req.url).protocol === 'https:' ? '; Secure' : ''
    c.header(
      'Set-Cookie',
      `${DEMO_COOKIE}=${body.identity}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure}`,
    )
    return c.json({ ok: true })
  })

  // --------------------------------------------------------------- listings

  app.get('/api/listings', async (c) => {
    const db = await prepareDatabase(c)
    if (!db)
      return c.json(
        { error: 'This app is still being set up. Please try again later.' },
        503,
      )

    const q = (c.req.query('q') || '').trim().slice(0, 100)
    const area = (c.req.query('area') || '').trim().slice(0, 60)
    const type = (c.req.query('type') || '').trim()
    const sort = c.req.query('sort') || 'newest'
    const available = !['0', 'false'].includes(c.req.query('available') || '1')
    if (type && !isRoomType(type))
      throw new InputError('Choose a valid room type.')
    if (!(sort in SORTS)) throw new InputError('Choose a valid sort order.')

    const priceQuery = (name: string, label: string) => {
      const raw = c.req.query(name)
      if (!raw) return undefined
      const value = Number(raw)
      if (!Number.isInteger(value) || value < 0 || value > 100_000)
        throw new InputError(`${label} must be a valid amount.`)
      return value
    }
    const minPrice = priceQuery('minPrice', 'Minimum rent')
    const maxPrice = priceQuery('maxPrice', 'Maximum rent')
    if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice)
      throw new InputError('Minimum rent cannot be more than maximum rent.')

    const where: string[] = []
    const binds: (string | number)[] = []
    if (available) where.push('l.rooms_available > 0')
    if (q) {
      const like = `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`
      const n = binds.length
      where.push(
        `(l.title ILIKE $${n + 1} OR l.description ILIKE $${n + 2} OR l.area ILIKE $${n + 3} OR l.address ILIKE $${n + 4})`,
      )
      binds.push(like, like, like, like)
    }
    if (area) {
      where.push(`LOWER(l.area) = LOWER($${binds.length + 1})`)
      binds.push(area)
    }
    if (type) {
      where.push(`l.room_type = $${binds.length + 1}`)
      binds.push(type)
    }
    if (minPrice !== undefined) {
      where.push(`l.price_usd >= $${binds.length + 1}`)
      binds.push(minPrice)
    }
    if (maxPrice !== undefined) {
      where.push(`l.price_usd <= $${binds.length + 1}`)
      binds.push(maxPrice)
    }

    const sql = `
      SELECT ${LISTING_COLUMNS} ${LISTING_FROM}
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY ${SORTS[sort]}
      LIMIT 100
    `
    const result = await db.query<ListingRow>(sql, binds)
    return c.json({ listings: result.rows.map(mapListing) })
  })

  app.get('/api/listings/:id', async (c) => {
    const db = await prepareDatabase(c)
    if (!db)
      return c.json(
        { error: 'This app is still being set up. Please try again later.' },
        503,
      )
    const { rows } = await db.query<ListingRow>(
      `SELECT ${LISTING_COLUMNS} ${LISTING_FROM} WHERE l.id = $1`,
      [c.req.param('id')],
    )
    const row = (rows[0] as ListingRow) ?? null
    return row
      ? c.json({ listing: mapListing(row) })
      : c.json({ error: 'Listing not found.' }, 404)
  })

  app.get('/api/images/listings/:file', async (c) => {
    const key = `listings/${c.req.param('file')}`
    if (!UPLOAD_KEY_RE.test(key) || !c.env.FILES)
      return c.json({ error: 'Image not found.' }, 404)
    const object = await c.env.FILES.get(key)
    if (!object) return c.json({ error: 'Image not found.' }, 404)
    const contentType =
      IMAGE_CONTENT_TYPES[key.split('.').pop() || ''] || 'application/octet-stream'
    return new Response(object.body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  })

  // ---------------------------------------------------------------- profile

  app.get('/api/profile', async (c) => {
    const profile = await getProfile(c.get('db'), c.get('user').sub)
    return c.json({ profile })
  })

  app.put('/api/profile', async (c) => {
    const db = c.get('db')
    const user = c.get('user')
    const body = await jsonBody(c)
    assertKeys(body, [
      'role',
      'fullName',
      'phone',
      'dateOfBirth',
      'agencyName',
      'paymentDetails',
      'marketingOptIn',
    ])
    const { rows: existingRows } = await db.query<ProfileRow>(
      'SELECT * FROM profiles WHERE sub = $1',
      [user.sub],
    )
    const existingRow = (existingRows[0] as ProfileRow) ?? null
    const existing = existingRow ? mapProfile(existingRow) : null

    let role: Role
    if (existing) {
      if ('role' in body && body.role !== existing.role)
        throw new InputError('Account type cannot be changed.')
      role = existing.role
    } else {
      role = roleValue(body.role)
    }

    const fullName = text(body.fullName, 'Full name', 2, 80)
    const phone = phoneValue(body.phone, 'Phone number')
    let agencyName: string | null = null
    let paymentDetails: string | null = null
    let dateOfBirth: string | null = null
    if (role === 'agent') {
      agencyName = text(body.agencyName, 'Agency name', 2, 80)
      paymentDetails = text(body.paymentDetails, 'Payment details', 10, 700)
    } else {
      dateOfBirth = existing?.dateOfBirth ?? null
      if ('dateOfBirth' in body)
        dateOfBirth = dateOfBirthValue(body.dateOfBirth)
    }

    let marketingOptIn = existing?.marketingOptIn ?? false
    if ('marketingOptIn' in body) {
      if (typeof body.marketingOptIn !== 'boolean')
        throw new InputError('Marketing choice must be true or false.')
      marketingOptIn = body.marketingOptIn
    }

    const now = Date.now()
    if (existing) {
      await db.query(
        `UPDATE profiles
         SET full_name = $1, phone = $2, date_of_birth = $3, agency_name = $4, payment_details = $5, marketing_opt_in = $6, marketing_updated_at = $7, auth_email = COALESCE(auth_email, $8), updated_at = $9
         WHERE sub = $10`,
        [
          fullName,
          phone,
          dateOfBirth,
          agencyName,
          paymentDetails,
          marketingOptIn ? 1 : 0,
          now,
          user.email?.trim().toLowerCase() || null,
          now,
          user.sub,
        ],
      )
    } else {
      await db.query(
        `INSERT INTO profiles
          (sub, auth_email, role, full_name, phone, date_of_birth, agency_name, payment_details, marketing_opt_in, marketing_updated_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          user.sub,
          user.email?.trim().toLowerCase() || null,
          role,
          fullName,
          phone,
          dateOfBirth,
          agencyName,
          paymentDetails,
          marketingOptIn ? 1 : 0,
          now,
          now,
          now,
        ],
      )
    }
    return c.json({ profile: await getProfile(db, user.sub) }, existing ? 200 : 201)
  })

  app.post('/api/consent', async (c) => {
    const db = c.get('db')
    const user = c.get('user')
    const profile = await getProfile(db, user.sub)
    if (!profile)
      return c.json({ error: 'Complete your account setup first.' }, 409)
    const body = await jsonBody(c)
    assertKeys(body, [
      'termsAccepted',
      'privacyAccepted',
      'ageConfirmed',
      'crossBorderAccepted',
      'marketingOptIn',
    ])
    if (
      body.termsAccepted !== true ||
      body.privacyAccepted !== true ||
      body.ageConfirmed !== true ||
      body.crossBorderAccepted !== true
    )
      throw new InputError('Please accept the required privacy choices to create an account.')
    if (typeof body.marketingOptIn !== 'boolean')
      throw new InputError('Choose whether you want updates.')
    const now = Date.now()
    await db.query(
      `UPDATE profiles
       SET terms_accepted_at = COALESCE(terms_accepted_at, $1),
           privacy_accepted_at = COALESCE(privacy_accepted_at, $2),
           age_confirmed_at = COALESCE(age_confirmed_at, $3),
           cross_border_consent_at = COALESCE(cross_border_consent_at, $4),
           marketing_opt_in = $5,
           marketing_updated_at = $6,
           updated_at = $7
       WHERE sub = $8`,
      [
        now,
        now,
        now,
        now,
        body.marketingOptIn ? 1 : 0,
        now,
        now,
        user.sub,
      ],
    )
    return c.json({ profile: await getProfile(db, user.sub) })
  })

  // Administrative actions are available only to the configured operator
  // account, whose identity is verified by the sign-in provider.
  async function requireAdmin(c: any) {
    const user = c.get('user') as AuthUser
    const db = c.get('db') as DbPool
    if (!isConfiguredAdmin(user, c.env))
      return { response: c.json({ error: 'Administrator access required.' }, 403) }
    const profile = await getProfile(db, user.sub)
    if (!profile || profile.role !== 'admin')
      return { response: c.json({ error: 'Administrator access required.' }, 403) }
    return { user, db }
  }

  app.get('/api/admin/users', async (c) => {
    const access = await requireAdmin(c)
    if ('response' in access) return access.response
    const { rows } = await access.db.query<{
      sub: string; auth_email: string | null; role: Role; full_name: string
      phone: string; created_at: number
    }>(`SELECT sub, auth_email, role, full_name, phone, created_at
       FROM profiles ORDER BY created_at DESC LIMIT 500`)
    return c.json({ users: rows })
  })

  app.patch('/api/admin/users/:sub', async (c) => {
    const access = await requireAdmin(c)
    if ('response' in access) return access.response
    const body = await jsonBody(c)
    assertKeys(body, ['role'])
    if (body.role !== 'student' && body.role !== 'agent')
      throw new InputError('Choose student or agent.')
    const sub = text(c.req.param('sub'), 'User', 1, 200)
    const result = await access.db.query(
      'UPDATE profiles SET role = $1, updated_at = $2 WHERE sub = $3 AND role <> \'admin\' RETURNING sub',
      [body.role, Date.now(), sub],
    )
    if (!result.rows.length) return c.json({ error: 'User not found or protected.' }, 404)
    if (body.role === 'student')
      await access.db.query('UPDATE listings SET rooms_available = 0, updated_at = $1 WHERE agent_sub = $2', [Date.now(), sub])
    return c.json({ ok: true })
  })

  app.delete('/api/admin/users/:sub', async (c) => {
    const access = await requireAdmin(c)
    if ('response' in access) return access.response
    const sub = text(c.req.param('sub'), 'User', 1, 200)
    if (sub === access.user.sub) return c.json({ error: 'You cannot delete the active admin account.' }, 409)
    const { rows: targets } = await access.db.query<{ role: Role }>(
      'SELECT role FROM profiles WHERE sub = $1', [sub],
    )
    if (!targets[0] || targets[0].role === 'admin')
      return c.json({ error: 'User not found or protected.' }, 404)
    const { rows: imageRows } = await access.db.query<{ image_key: string | null; attachment_keys: string | null }>(
      'SELECT image_key, attachment_keys FROM listings WHERE agent_sub = $1', [sub],
    )
    const client = await access.db.connect()
    try {
      await client.query('BEGIN')
      await client.query('INSERT INTO blocked_accounts (sub_hash, deleted_at) VALUES ($1, $2) ON CONFLICT (sub_hash) DO NOTHING', [await accountBlockKey(sub), Date.now()])
      await client.query('DELETE FROM requests WHERE student_sub = $1 OR agent_sub = $1', [sub])
      await client.query('DELETE FROM listings WHERE agent_sub = $1', [sub])
      await client.query('DELETE FROM profiles WHERE sub = $1', [sub])
      if (c.env.NEON_AUTH_JWKS_URL) {
        await client.query('DELETE FROM neon_auth.session WHERE "userId" = $1', [sub])
        await client.query('DELETE FROM neon_auth.account WHERE "userId" = $1', [sub])
        await client.query('DELETE FROM neon_auth."user" WHERE id = $1', [sub])
      }
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
    if (c.env.FILES) {
      const keys = imageRows.flatMap((row) => {
        const attachments = storedAttachmentKeys(row.attachment_keys)
        return [row.image_key, ...attachments].filter((key): key is string => Boolean(key) && UPLOAD_KEY_RE.test(key!))
      })
      await Promise.all(keys.map((key) => c.env.FILES!.delete(key).catch(() => undefined)))
    }
    return c.json({ ok: true })
  })

  // --------------------------------------------------------------- requests

  app.get('/api/requests', async (c) => {
    const db = c.get('db')
    const user = c.get('user')
    const profile = await getProfile(db, user.sub)
    if (!profile)
      return c.json({ error: 'Complete your account setup first.' }, 409)
    const sql =
      profile.role === 'agent'
        ? `${REQUEST_SELECT} WHERE r.agent_sub = $1 ORDER BY r.created_at DESC, r.id DESC LIMIT 100`
        : `${REQUEST_SELECT} WHERE r.student_sub = $1 ORDER BY r.created_at DESC, r.id DESC LIMIT 100`
    const result = await db.query<RequestRow>(sql, [user.sub])
    return c.json({ requests: result.rows.map(mapRequest) })
  })

  app.post('/api/requests', async (c) => {
    const db = c.get('db')
    const user = c.get('user')
    const profile = await getProfile(db, user.sub)
    if (!profile)
      return c.json({ error: 'Complete your account setup first.' }, 409)
    if (profile.role !== 'student')
      return c.json(
        { error: 'Only student accounts can send requests.' },
        403,
      )

    const body = await jsonBody(c)
    assertKeys(body, [
      'type',
      'listingId',
      'message',
      'viewingDate',
      'viewingTime',
    ])
    const type = requestTypeValue(body.type)
    const listingId = text(body.listingId, 'Listing', 1, 100)
    const { rows: listingRows } = await db.query<ListingRow>(
      `SELECT ${LISTING_COLUMNS} ${LISTING_FROM} WHERE l.id = $1`,
      [listingId],
    )
    const listing = (listingRows[0] as ListingRow) ?? null
    if (!listing) return c.json({ error: 'Listing not found.' }, 404)

    let message = ''
    let viewingDate: string | null = null
    let viewingTime: string | null = null
    if (type === 'enquiry') {
      message = text(body.message, 'Message', 5, 1000)
    } else {
      message = optionalText(body.message, 'Message', type === 'booking' ? 500 : 1000)
    }
    if (type === 'viewing') {
      viewingDate = dateValue(body.viewingDate)
      viewingTime = timeValue(body.viewingTime)
    } else if (
      (body.viewingDate !== undefined && body.viewingDate !== null) ||
      (body.viewingTime !== undefined && body.viewingTime !== null)
    ) {
      throw new InputError('Viewing date and time are only for viewing requests.')
    }
    if (type === 'booking' && listing.rooms_available < 1)
      return c.json(
        {
          error:
            'This listing is fully booked. You can still send an enquiry or book a viewing.',
        },
        409,
      )

    const id = crypto.randomUUID()
    const now = Date.now()
    const status: RequestStatus = type === 'enquiry' ? 'new' : 'pending'
    await db.query(
      `INSERT INTO requests
        (id, type, status, listing_id, listing_title, listing_area, listing_price_usd,
         listing_deposit_usd, listing_agent_fee_usd,
         agent_sub, student_sub, student_name, student_phone, student_email, message,
         viewing_date, viewing_time, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)`,
      [
        id,
        type,
        status,
        listing.id,
        listing.title,
        listing.area,
        listing.price_usd,
        listing.deposit_usd ?? 0,
        listing.agent_fee_usd ?? 0,
        listing.agent_sub,
        user.sub,
        profile.fullName,
        profile.phone,
        user.email?.trim() || null,
        message,
        viewingDate,
        viewingTime,
        now,
        now,
      ],
    )
    const request = await fetchRequest(db, id)
    return c.json({ request: request ? mapRequest(request) : null }, 201)
  })

  app.patch('/api/requests/:id', async (c) => {
    const db = c.get('db')
    const user = c.get('user')
    const profile = await getProfile(db, user.sub)
    if (!profile)
      return c.json({ error: 'Complete your account setup first.' }, 409)
    const body = await jsonBody(c)
    assertKeys(body, ['action'])
    const action = body.action
    if (
      typeof action !== 'string' ||
      !['confirm', 'decline', 'cancel', 'complete', 'respond', 'close'].includes(
        action,
      )
    )
      throw new InputError('Choose a valid action.')

    const { rows: rowRows } = await db.query<{
      id: string
      type: RequestType
      status: RequestStatus
      listing_id: string
      agent_sub: string
      student_sub: string
    }>('SELECT * FROM requests WHERE id = $1', [c.req.param('id')])
    const row = (rowRows[0] as {
      id: string
      type: RequestType
      status: RequestStatus
      listing_id: string
      agent_sub: string
      student_sub: string
    }) ?? null
    if (!row) return c.json({ error: 'Request not found.' }, 404)
    const isAgent = profile.role === 'agent' && row.agent_sub === user.sub
    const isStudent =
      profile.role === 'student' && row.student_sub === user.sub
    if (!isAgent && !isStudent)
      return c.json({ error: 'Request not found.' }, 404)

    const now = Date.now()
    const changeStatus = async (from: RequestStatus, to: RequestStatus) => {
      const { rows } = await db.query(
        'UPDATE requests SET status = $1, updated_at = $2 WHERE id = $3 AND status = $4 RETURNING id',
        [to, now, row.id, from],
      )
      return rows.length > 0
    }
    const conflict = () =>
      c.json(
        { error: 'This request has already changed. Refresh and try again.' },
        409,
      )

    if (row.type === 'enquiry') {
      if (!isAgent)
        return c.json({ error: 'Only the agent can update an enquiry.' }, 403)
      if (action === 'respond') {
        if (row.status !== 'new') return conflict()
        if (!(await changeStatus('new', 'replied'))) return conflict()
      } else if (action === 'close') {
        if (!['new', 'replied'].includes(row.status)) return conflict()
        if (!(await changeStatus(row.status, 'closed'))) return conflict()
      } else {
        return c.json(
          { error: 'For an enquiry, use respond or close.' },
          400,
        )
      }
    } else if (row.type === 'booking') {
      if (action === 'confirm') {
        if (!isAgent)
          return c.json({ error: 'Only the agent can confirm a booking.' }, 403)
        if (row.status !== 'pending') return conflict()
        if (!(await changeStatus('pending', 'confirmed'))) return conflict()
        const { rows: spotRows } = await db.query(
          `UPDATE listings SET rooms_available = rooms_available - 1, updated_at = $1
           WHERE id = $2 AND rooms_available > 0 RETURNING rooms_available`,
          [now, row.listing_id],
        )
        const spot = spotRows[0]
        if (!spot) {
          await db.query(
            "UPDATE requests SET status = 'pending', updated_at = $1 WHERE id = $2 AND status = 'confirmed'",
            [now, row.id],
          )
          return c.json(
            {
              error:
                'No spots are left for this listing. Decline the request instead.',
            },
            409,
          )
        }
      } else if (action === 'decline') {
        if (!isAgent)
          return c.json({ error: 'Only the agent can decline a booking.' }, 403)
        if (row.status !== 'pending') return conflict()
        if (!(await changeStatus('pending', 'declined'))) return conflict()
      } else if (action === 'cancel') {
        if (!['pending', 'confirmed'].includes(row.status)) return conflict()
        const wasConfirmed = row.status === 'confirmed'
        if (!(await changeStatus(row.status, 'cancelled'))) return conflict()
        if (wasConfirmed) {
          await db.query(
            'UPDATE listings SET rooms_available = rooms_available + 1, updated_at = $1 WHERE id = $2',
            [now, row.listing_id],
          )
        }
      } else {
        return c.json(
          { error: 'For a booking, use confirm, decline or cancel.' },
          400,
        )
      }
    } else {
      // Viewing
      if (action === 'confirm' || action === 'decline' || action === 'complete') {
        if (!isAgent)
          return c.json(
            { error: 'Only the agent can confirm or decline a viewing.' },
            403,
          )
        if (action === 'confirm') {
          if (row.status !== 'pending') return conflict()
          if (!(await changeStatus('pending', 'confirmed'))) return conflict()
        } else if (action === 'decline') {
          if (row.status !== 'pending') return conflict()
          if (!(await changeStatus('pending', 'declined'))) return conflict()
        } else {
          if (row.status !== 'confirmed') return conflict()
          if (!(await changeStatus('confirmed', 'completed'))) return conflict()
        }
      } else if (action === 'cancel') {
        if (!['pending', 'confirmed'].includes(row.status)) return conflict()
        if (!(await changeStatus(row.status, 'cancelled'))) return conflict()
      } else {
        return c.json(
          { error: 'For a viewing, use confirm, decline, complete or cancel.' },
          400,
        )
      }
    }

    const request = await fetchRequest(db, row.id)
    return request
      ? c.json({ request: mapRequest(request) })
      : c.json({ error: 'Request not found.' }, 404)
  })

  // ---------------------------------------------------------- agent routes

  const agentAccess = async (db: DbPool, sub: string) => {
    const profile = await getProfile(db, sub)
    if (!profile)
      return { error: 'Complete your account setup first.', status: 409 } as const
    if (profile.role !== 'agent')
      return { error: 'Only agent accounts can do this.', status: 403 } as const
    return { profile, db, sub } as const
  }

  app.get('/api/agent/listings', async (c) => {
    const access = await agentAccess(c.get('db'), c.get('user').sub)
    if ('error' in access) return c.json({ error: access.error }, access.status)
    const result = await access.db.query<ListingRow>(
      `SELECT ${LISTING_COLUMNS} ${LISTING_FROM}
       WHERE l.agent_sub = $1 ORDER BY l.created_at DESC, l.id DESC LIMIT 100`,
      [access.sub],
    )
    return c.json({ listings: result.rows.map(mapListing) })
  })

  app.post('/api/agent/listings', async (c) => {
    const access = await agentAccess(c.get('db'), c.get('user').sub)
    if ('error' in access) return c.json({ error: access.error }, access.status)
    const fields = parseListingInput(await jsonBody(c))
    const id = crypto.randomUUID()
    const now = Date.now()
    await access.db.query(
      `INSERT INTO listings
        (id, agent_sub, title, description, area, address, distance_km, room_type,
         price_usd, deposit_usd, agent_fee_usd, rooms_available, amenities, image_key, attachment_keys, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
      [
        id,
        access.sub,
        fields.title,
        fields.description,
        fields.area,
        fields.address,
        fields.distanceKm,
        fields.roomType,
        fields.priceUsd,
        fields.depositUsd,
        fields.agentFeeUsd,
        fields.roomsAvailable,
        fields.amenities,
        fields.imageKey ?? null,
        JSON.stringify(fields.attachmentKeys ?? []),
        now,
        now,
      ],
    )
    const { rows: rowRows } = await access.db.query<ListingRow>(
      `SELECT ${LISTING_COLUMNS} ${LISTING_FROM} WHERE l.id = $1`,
      [id],
    )
    const row = (rowRows[0] as ListingRow) ?? null
    return c.json({ listing: row ? mapListing(row) : null }, 201)
  })

  app.patch('/api/agent/listings/:id', async (c) => {
    const access = await agentAccess(c.get('db'), c.get('user').sub)
    if ('error' in access) return c.json({ error: access.error }, access.status)
    const id = c.req.param('id')
    const { rows: existingRows } = await access.db.query<{ agent_sub: string; image_key: string | null; attachment_keys: string | null }>(
      'SELECT agent_sub, image_key, attachment_keys FROM listings WHERE id = $1',
      [id],
    )
    const existing = (existingRows[0] as { agent_sub: string; image_key: string | null; attachment_keys: string | null }) ?? null
    if (!existing || existing.agent_sub !== access.sub)
      return c.json({ error: 'Listing not found.' }, 404)
    const fields = parseListingInput(await jsonBody(c))
    const nextImageKey =
      fields.imageKey === undefined ? existing.image_key : fields.imageKey
    const oldAttachmentKeys = storedAttachmentKeys(existing.attachment_keys)
    const nextAttachmentKeys = fields.attachmentKeys ?? oldAttachmentKeys
    await access.db.query(
      `UPDATE listings SET
         title = $1, description = $2, area = $3, address = $4, distance_km = $5,
         room_type = $6, price_usd = $7, deposit_usd = $8, agent_fee_usd = $9,
         rooms_available = $10, amenities = $11, image_key = $12, attachment_keys = $13, updated_at = $14
       WHERE id = $15 AND agent_sub = $16`,
      [
        fields.title,
        fields.description,
        fields.area,
        fields.address,
        fields.distanceKm,
        fields.roomType,
        fields.priceUsd,
        fields.depositUsd,
        fields.agentFeeUsd,
        fields.roomsAvailable,
        fields.amenities,
        nextImageKey,
        JSON.stringify(nextAttachmentKeys),
        Date.now(),
        id,
        access.sub,
      ],
    )
    if (
      existing.image_key &&
      UPLOAD_KEY_RE.test(existing.image_key) &&
      existing.image_key !== nextImageKey &&
      c.env.FILES
    ) {
      await c.env.FILES.delete(existing.image_key).catch(() => undefined)
    }
    if (c.env.FILES) await Promise.all(oldAttachmentKeys.filter((key) => !nextAttachmentKeys.includes(key) && UPLOAD_KEY_RE.test(key)).map((key) => c.env.FILES!.delete(key).catch(() => undefined)))
    const { rows: rowRows2 } = await access.db.query<ListingRow>(
      `SELECT ${LISTING_COLUMNS} ${LISTING_FROM} WHERE l.id = $1`,
      [id],
    )
    const row2 = (rowRows2[0] as ListingRow) ?? null
    return c.json({ listing: row2 ? mapListing(row2) : null })
  })

  app.delete('/api/agent/listings/:id', async (c) => {
    const access = await agentAccess(c.get('db'), c.get('user').sub)
    if ('error' in access) return c.json({ error: access.error }, access.status)
    const id = c.req.param('id')
    const { rows: existingRows } = await access.db.query<{ agent_sub: string; image_key: string | null; attachment_keys: string | null }>(
      'SELECT agent_sub, image_key, attachment_keys FROM listings WHERE id = $1',
      [id],
    )
    const existing = (existingRows[0] as { agent_sub: string; image_key: string | null; attachment_keys: string | null }) ?? null
    if (!existing || existing.agent_sub !== access.sub)
      return c.json({ error: 'Listing not found.' }, 404)
    const { rows: openRows } = await access.db.query<{ count: number }>(
      `SELECT COUNT(*) AS count FROM requests
       WHERE listing_id = $1 AND type IN ('booking', 'viewing')
         AND status IN ('pending', 'confirmed')`,
      [id],
    )
    const open = openRows[0] as { count: number } | undefined
    if (open && Number(open.count) > 0)
      return c.json(
        {
          error:
            'Resolve open booking and viewing requests before deleting this listing.',
        },
        409,
      )
    await access.db.query(
      'DELETE FROM listings WHERE id = $1 AND agent_sub = $2',
      [id, access.sub],
    )
    if (existing.image_key && UPLOAD_KEY_RE.test(existing.image_key) && c.env.FILES)
      await c.env.FILES.delete(existing.image_key).catch(() => undefined)
    if (c.env.FILES && existing.attachment_keys) {
      const keys = storedAttachmentKeys(existing.attachment_keys)
      await Promise.all(keys.filter((key) => UPLOAD_KEY_RE.test(key)).map((key) => c.env.FILES!.delete(key).catch(() => undefined)))
    }
    return c.json({ ok: true })
  })

  app.post('/api/agent/images', async (c) => {
    const access = await agentAccess(c.get('db'), c.get('user').sub)
    if ('error' in access) return c.json({ error: access.error }, access.status)
    if (!c.env.FILES)
      return c.json({ error: 'Photo storage is not set up yet.' }, 503)
    const contentType = (c.req.header('Content-Type') || '')
      .split(';')[0]
      .trim()
      .toLowerCase()
    const ext = IMAGE_TYPES[contentType]
    if (!ext)
      return c.json(
        { error: 'Upload a JPG, PNG or WebP photo.' },
        400,
      )
    const buffer = await c.req.arrayBuffer()
    if (buffer.byteLength > MAX_IMAGE_BYTES)
      return c.json({ error: 'Photo must be 3 MB or smaller.' }, 413)
    if (buffer.byteLength < 12)
      return c.json({ error: 'That photo file is empty or broken.' }, 400)
    const bytes = new Uint8Array(buffer)
    if (!hasImageSignature(bytes, ext))
      return c.json({ error: 'That file is not a valid photo.' }, 400)
    const key = `listings/${crypto.randomUUID()}.${ext}`
    await c.env.FILES.put(key, buffer, { httpMetadata: { contentType } })
    return c.json({ key, url: imageUrlFor(key) }, 201)
  })

  app.notFound((c) =>
    c.req.path === '/api' || c.req.path.startsWith('/api/')
      ? c.json({ error: 'Endpoint not found.' }, 404)
      : c.env.ASSETS.fetch(c.req.raw),
  )
  app.onError((error, c) => {
    if (error instanceof InputError) return c.json({ error: error.message }, 400)
    console.error('Request failed', c.req.method, c.req.path, error)
    return c.json({ error: 'Something went wrong. Please try again.' }, 500)
  })
  return app
}
