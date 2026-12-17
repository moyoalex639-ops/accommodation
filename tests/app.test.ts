import { afterAll, beforeAll, expect, test } from 'bun:test'
import { newDb } from 'pg-mem'
import { createApp } from '../src/worker/app'
import { currentUser, type Env } from '../src/worker/auth'
import type { DbPool } from '../src/worker/db'

const memDb = newDb()
const pgAdapters = memDb.adapters.createPg()

class MemoryBucket {
  store = new Map<string, { bytes: Uint8Array; contentType?: string }>()

  async put(
    key: string,
    value: ArrayBuffer | Uint8Array | string,
    options?: { httpMetadata?: { contentType?: string } },
  ) {
    const bytes =
      typeof value === 'string'
        ? new TextEncoder().encode(value)
        : value instanceof Uint8Array
          ? value
          : new Uint8Array(value)
    this.store.set(key, {
      bytes,
      contentType: options?.httpMetadata?.contentType,
    })
  }

  async get(key: string) {
    const item = this.store.get(key)
    if (!item) return null
    return {
      body: item.bytes,
      httpMetadata: { contentType: item.contentType },
    }
  }

  async delete(key: string) {
    this.store.delete(key)
  }
}

let env: Env
let bucket: MemoryBucket
let pool: any

beforeAll(async () => {
  pool = new pgAdapters.Pool()
  bucket = new MemoryBucket()
  env = {
    DB: pool as unknown as DbPool,
    FILES: bucket as unknown as R2Bucket,
    APP_ORIGIN: 'https://app.example.test',
    ASSETS: {
      fetch: async () => new Response('public page'),
    } as unknown as Fetcher,
  }
}, 20_000)

afterAll(async () => {
  await pool?.end?.()
})

// This identity seam exists only in the app factory. The Worker entrypoint
// never reads these test headers and always calls the real auth SDK.
const app = createApp(async (request) => {
  const sub = request.headers.get('test-user')
  return sub
    ? {
        sub,
        email: sub.startsWith('student') ? `${sub}@example.test` : undefined,
      }
    : null
})

type CallOptions = {
  user?: string
  method?: string
  body?: unknown
  origin?: string | null
  headers?: Record<string, string>
  envOverride?: Env
  url?: string
}

type TestResponse = Omit<Response, 'json'> & {
  json<T = any>(): Promise<T>
}

async function call(
  path: string,
  options: CallOptions = {},
): Promise<TestResponse> {
  const {
    user,
    method = 'GET',
    body,
    origin = env.APP_ORIGIN,
    headers = {},
    envOverride,
    url = `https://app.example.test${path}`,
  } = options
  const isRaw =
    typeof body === 'string' ||
    body instanceof Uint8Array ||
    body instanceof ArrayBuffer
  const requestHeaders: Record<string, string> = {
    ...(user ? { 'test-user': user } : {}),
    ...(origin ? { Origin: origin } : {}),
    ...headers,
  }
  if (body !== undefined && !isRaw && !requestHeaders['Content-Type'])
    requestHeaders['Content-Type'] = 'application/json'
  return app.request(
    url,
    {
      method,
      headers: requestHeaders,
      ...(body === undefined
        ? {}
        : {
            body: isRaw
              ? (body as BodyInit)
              : JSON.stringify(body),
          }),
    },
    envOverride ?? env,
  ) as unknown as Promise<TestResponse>
}

const agentProfileBody = (overrides: Record<string, unknown> = {}) => ({
  role: 'agent',
  fullName: 'Nomsa Dube',
  phone: '+263 77 000 0100',
  agencyName: 'Kuhle Student Living',
  paymentDetails:
    'EcoCash: 077 000 0100 (Kuhle Student Living)\nBank: ZB Bank, account 01234567890',
  ...overrides,
})

const studentProfileBody = (overrides: Record<string, unknown> = {}) => ({
  role: 'student',
  fullName: 'Tariro Moyo',
  phone: '+263 77 000 0001',
  ...overrides,
})

const listingBody = (overrides: Record<string, unknown> = {}) => ({
  title: 'Sunny room in Ascot',
  description:
    'A bright and quiet room with a desk, wardrobe and water included. Close to campus.',
  area: 'Ascot',
  address: '12 Fife Street, Ascot',
  distanceKm: 1.2,
  roomType: 'Single room',
  priceUsd: 180,
  depositUsd: 180,
  agentFeeUsd: 90,
  roomsAvailable: 2,
  amenities: ['Wi-Fi', 'Water'],
  ...overrides,
})

async function makeAgent(sub: string, overrides: Record<string, unknown> = {}) {
  const response = await call('/api/profile', {
    user: sub,
    method: 'PUT',
    body: agentProfileBody(overrides),
  })
  expect(response.status).toBe(201)
  return response.json()
}

async function makeStudent(sub: string, overrides: Record<string, unknown> = {}) {
  const response = await call('/api/profile', {
    user: sub,
    method: 'PUT',
    body: studentProfileBody(overrides),
  })
  expect(response.status).toBe(201)
  return response.json()
}

async function makeListing(sub: string, overrides: Record<string, unknown> = {}) {
  const response = await call('/api/agent/listings', {
    user: sub,
    method: 'POST',
    body: listingBody(overrides),
  })
  expect(response.status).toBe(201)
  return ((await response.json()) as { listing: Record<string, any> }).listing
}

const futureDate = (days = 7) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)

const jpegBytes = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x02, 0x03,
])

/* ------------------------------------------------------------------ tests */

test('public pages stay open while private routes refuse signed-out calls', async () => {
  for (const [path, method] of [
    ['/api/profile', 'GET'],
    ['/api/profile', 'PUT'],
    ['/api/consent', 'POST'],
    ['/api/requests', 'GET'],
    ['/api/agent/listings', 'GET'],
    ['/api/agent/images', 'POST'],
  ]) {
    const response = await call(path!, { method })
    expect(response.status).toBe(401)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  }
  expect(await (await call('/')).text()).toBe('public page')
  expect((await call('/api/health')).status).toBe(200)
  expect((await call('/api/listings')).status).toBe(200)
  // Local identity switching is never available on a hosted origin.
  expect(
    (
      await call('/api/demo/identity', {
        method: 'POST',
        body: { identity: 'agent' },
      })
    ).status,
  ).toBe(404)
})

test('profiles are created once, roles are immutable and fields are validated', async () => {
  const created = await makeStudent('profile-student')
  expect(created.profile).toMatchObject({
    role: 'student',
    fullName: 'Tariro Moyo',
    agencyName: null,
    paymentDetails: null,
  })

  const switchRole = await call('/api/profile', {
    user: 'profile-student',
    method: 'PUT',
    body: studentProfileBody({ role: 'agent', agencyName: 'Nope' }),
  })
  expect(switchRole.status).toBe(400)
  expect((await switchRole.json()).error).toContain('cannot be changed')

  const updated = await call('/api/profile', {
    user: 'profile-student',
    method: 'PUT',
    body: { fullName: 'Tariro N. Moyo', phone: '+263 71 111 1111' },
  })
  expect(updated.status).toBe(200)
  expect((await updated.json()).profile).toMatchObject({
    role: 'student',
    fullName: 'Tariro N. Moyo',
    phone: '+263 71 111 1111',
  })

  expect(
    (
      await call('/api/profile', {
        user: 'profile-bad-role',
        method: 'PUT',
        body: studentProfileBody({ role: 'admin' }),
      })
    ).status,
  ).toBe(400)

  expect(
    (
      await call('/api/profile', {
        user: 'profile-bad-agent',
        method: 'PUT',
        body: agentProfileBody({ paymentDetails: 'short' }),
      })
    ).status,
  ).toBe(400)

  expect(
    (
      await call('/api/profile', {
        user: 'profile-bad-phone',
        method: 'PUT',
        body: studentProfileBody({ phone: 'abc' }),
      })
    ).status,
  ).toBe(400)

  expect(
    (
      await call('/api/profile', {
        user: 'profile-spoof',
        method: 'PUT',
        body: studentProfileBody({ ownerSub: 'someone-else' }),
      })
    ).status,
  ).toBe(400)

  const missing = await call('/api/requests', { user: 'profile-missing' })
  expect(missing.status).toBe(409)
})

test('signup consent is recorded and marketing choice can be withdrawn', async () => {
  await makeStudent('consent-student')

  const missingConsent = await call('/api/consent', {
    user: 'consent-student',
    method: 'POST',
    body: {
      termsAccepted: true,
      privacyAccepted: true,
      ageConfirmed: true,
      crossBorderAccepted: false,
      marketingOptIn: true,
    },
  })
  expect(missingConsent.status).toBe(400)
  expect((await missingConsent.json()).error).toContain('required privacy choices')

  const recorded = await call('/api/consent', {
    user: 'consent-student',
    method: 'POST',
    body: {
      termsAccepted: true,
      privacyAccepted: true,
      ageConfirmed: true,
      crossBorderAccepted: true,
      marketingOptIn: false,
    },
  })
  expect(recorded.status).toBe(200)
  expect((await recorded.json()).profile.marketingOptIn).toBe(false)

  const { rows: rowRows } = await env.DB!.query<Record<string, number | null>>(
    'SELECT terms_accepted_at, privacy_accepted_at, age_confirmed_at, cross_border_consent_at, marketing_opt_in FROM profiles WHERE sub = $1',
    ['consent-student'],
  )
  const row = (rowRows[0] as Record<string, number | null>) ?? null
  expect(row?.terms_accepted_at).toBeGreaterThan(0)
  expect(row?.privacy_accepted_at).toBeGreaterThan(0)
  expect(row?.age_confirmed_at).toBeGreaterThan(0)
  expect(row?.cross_border_consent_at).toBeGreaterThan(0)
  expect(row?.marketing_opt_in).toBe(0)

  const optedIn = await call('/api/profile', {
    user: 'consent-student',
    method: 'PUT',
    body: studentProfileBody({ marketingOptIn: true }),
  })
  expect(optedIn.status).toBe(200)
  expect((await optedIn.json()).profile.marketingOptIn).toBe(true)

  const optedOut = await call('/api/profile', {
    user: 'consent-student',
    method: 'PUT',
    body: studentProfileBody({ marketingOptIn: false }),
  })
  expect(optedOut.status).toBe(200)
  expect((await optedOut.json()).profile.marketingOptIn).toBe(false)
})

test('agents publish and edit listings while students cannot', async () => {
  await makeAgent('agent-a')
  await makeAgent('agent-b')
  await makeStudent('student-no-agent')

  const forbidden = await call('/api/agent/listings', {
    user: 'student-no-agent',
    method: 'POST',
    body: listingBody(),
  })
  expect(forbidden.status).toBe(403)

  const noProfile = await call('/api/agent/listings', {
    user: 'agent-noprofile',
    method: 'POST',
    body: listingBody(),
  })
  expect(noProfile.status).toBe(409)

  const listing = await makeListing('agent-a', {
    title: 'Kudzu room in Ascot',
    priceUsd: 180,
    depositUsd: 180,
    agentFeeUsd: 90,
    roomsAvailable: 2,
  })
  expect(listing).toMatchObject({
    title: 'Kudzu room in Ascot',
    area: 'Ascot',
    priceUsd: 180,
    depositUsd: 180,
    agentFeeUsd: 90,
    roomsAvailable: 2,
    amenities: ['Wi-Fi', 'Water'],
    imageUrl: null,
    agent: {
      agencyName: 'Kuhle Student Living',
      contactName: 'Nomsa Dube',
      phone: '+263 77 000 0100',
    },
  })
  expect(listing.agent.paymentDetails).toBeUndefined()

  const publicDetail = await call(`/api/listings/${listing.id}`)
  expect(publicDetail.status).toBe(200)
  const publicBody = await publicDetail.json()
  expect(publicBody.listing.agent.paymentDetails).toBeUndefined()

  // Another agent can neither edit nor delete this listing.
  expect(
    (
      await call(`/api/agent/listings/${listing.id}`, {
        user: 'agent-b',
        method: 'PATCH',
        body: listingBody({ title: 'Hijacked listing title' }),
      })
    ).status,
  ).toBe(404)
  expect(
    (
      await call(`/api/agent/listings/${listing.id}`, {
        user: 'agent-b',
        method: 'DELETE',
      })
    ).status,
  ).toBe(404)

  const edited = await call(`/api/agent/listings/${listing.id}`, {
    user: 'agent-a',
    method: 'PATCH',
    body: listingBody({
      title: 'Kudzu room in Ascot — updated',
      priceUsd: 195,
      depositUsd: 200,
      agentFeeUsd: 100,
      roomsAvailable: 0,
      amenities: ['Wi-Fi', 'Water', 'Security'],
    }),
  })
  expect(edited.status).toBe(200)
  const editedListing = (await edited.json()).listing
  expect(editedListing).toMatchObject({
    title: 'Kudzu room in Ascot — updated',
    priceUsd: 195,
    depositUsd: 200,
    agentFeeUsd: 100,
    roomsAvailable: 0,
    amenities: ['Wi-Fi', 'Water', 'Security'],
  })
  expect(editedListing.agent.paymentDetails).toBeUndefined()

  // A listing with no spots open is hidden from available search.
  const availableSearch = await call('/api/listings?q=Kudzu')
  expect((await availableSearch.json()).listings).toHaveLength(0)
  const allSearch = await call('/api/listings?q=Kudzu&available=0')
  expect((await allSearch.json()).listings).toHaveLength(1)

  for (const body of [
    listingBody({ roomType: 'Castle' }),
    listingBody({ priceUsd: -5 }),
    listingBody({ priceUsd: 10 }),
    listingBody({ depositUsd: -1 }),
    listingBody({ depositUsd: 20001 }),
    listingBody({ depositUsd: 10.5 }),
    listingBody({ agentFeeUsd: -1 }),
    listingBody({ agentFeeUsd: 5001 }),
    listingBody({ agentFeeUsd: 10.5 }),
    listingBody({ roomsAvailable: 1.5 }),
    listingBody({ distanceKm: 0 }),
    listingBody({ description: 'Too short' }),
    listingBody({ area: '' }),
    listingBody({ amenities: 'Wi-Fi' }),
    listingBody({ amenities: Array(13).fill('Wi-Fi') }),
    listingBody({ imageKey: 'https://evil.example/photo.jpg' }),
    listingBody({ ownerSub: 'agent-b' }),
  ]) {
    expect(
      (
        await call('/api/agent/listings', {
          user: 'agent-a',
          method: 'POST',
          body,
        })
      ).status,
    ).toBe(400)
  }

  // A student sees only their own requests, so this listing is not theirs.
  const agentListings = await call('/api/agent/listings', { user: 'agent-b' })
  expect(
    ((await agentListings.json()) as { listings: unknown[] }).listings.some(
      (item: any) => item.id === listing.id,
    ),
  ).toBe(false)
})

test('search filters by word, room type, price, area and sorts results', async () => {
  await makeAgent('agent-search')
  const cheap = await makeListing('agent-search', {
    title: 'Zambezi budget single',
    area: 'Bradfield',
    roomType: 'Single room',
    priceUsd: 120,
    roomsAvailable: 2,
    distanceKm: 2.4,
  })
  const mid = await makeListing('agent-search', {
    title: 'Zambezi garden studio',
    area: 'Famona',
    roomType: 'Studio',
    priceUsd: 260,
    roomsAvailable: 1,
    distanceKm: 1.9,
  })
  const far = await makeListing('agent-search', {
    title: 'Zambezi shared house',
    area: 'Hillside',
    roomType: 'Shared room',
    priceUsd: 90,
    roomsAvailable: 0,
    distanceKm: 3.1,
  })

  const ids = async (query: string) => {
    const response = await call(`/api/listings?${query}`)
    expect(response.status).toBe(200)
    return ((await response.json()) as { listings: { id: string }[] }).listings.map(
      (item) => item.id,
    )
  }

  expect(await ids('q=Zambezi')).toEqual([mid.id, cheap.id])
  expect(await ids('q=Zambezi&available=0&sort=price_asc')).toEqual([
    far.id,
    cheap.id,
    mid.id,
  ])
  expect(await ids('q=Zambezi&sort=price_desc')).toEqual([mid.id, cheap.id])
  expect(await ids('q=Zambezi&sort=distance')).toEqual([mid.id, cheap.id])
  expect(await ids('q=Zambezi&type=Studio')).toEqual([mid.id])
  expect(await ids('q=Zambezi&maxPrice=150')).toEqual([cheap.id])
  expect(await ids('q=Zambezi&minPrice=150&maxPrice=300')).toEqual([mid.id])
  expect(await ids('q=Zambezi&area=famona')).toEqual([mid.id])
  expect(await ids('q=zambezi')).toEqual([mid.id, cheap.id])
  expect(await ids('q=NoSuchPlaceName')).toEqual([])
  // LIKE wildcards in the query are treated as literal characters.
  expect(await ids('q=%25%25%25Zambezi')).toEqual([])

  for (const query of [
    'type=Castle',
    'sort=random',
    'minPrice=abc',
    'minPrice=300&maxPrice=100',
    'maxPrice=-1',
  ]) {
    expect((await call(`/api/listings?${query}`)).status).toBe(400)
  }
  expect((await call('/api/listings/does-not-exist')).status).toBe(404)
})

test('agents upload listing photos, replace or remove them and clean up on delete', async () => {
  await makeAgent('agent-photo')
  await makeStudent('student-photo')

  const studentUpload = await call('/api/agent/images', {
    user: 'student-photo',
    method: 'POST',
    body: jpegBytes,
    headers: { 'Content-Type': 'image/jpeg' },
  })
  expect(studentUpload.status).toBe(403)

  const upload = await call('/api/agent/images', {
    user: 'agent-photo',
    method: 'POST',
    body: jpegBytes,
    headers: { 'Content-Type': 'image/jpeg' },
  })
  expect(upload.status).toBe(201)
  const { key, url } = await upload.json()
  expect(key).toMatch(/^listings\/[0-9a-f-]{36}\.jpg$/)
  expect(url).toBe(`/api/images/${key}`)

  const imageResponse = await call(url)
  expect(imageResponse.status).toBe(200)
  expect(imageResponse.headers.get('Content-Type')).toBe('image/jpeg')
  expect(imageResponse.headers.get('Cache-Control')).toContain('immutable')
  expect(new Uint8Array(await imageResponse.arrayBuffer())).toEqual(jpegBytes)

  const badType = await call('/api/agent/images', {
    user: 'agent-photo',
    method: 'POST',
    body: jpegBytes,
    headers: { 'Content-Type': 'text/html' },
  })
  expect(badType.status).toBe(400)
  const badSignature = await call('/api/agent/images', {
    user: 'agent-photo',
    method: 'POST',
    body: new Uint8Array(20).fill(65),
    headers: { 'Content-Type': 'image/jpeg' },
  })
  expect(badSignature.status).toBe(400)

  const listing = await makeListing('agent-photo', {
    title: 'Photo home in Selborne',
    imageKey: key,
  })
  expect(listing.imageKey).toBe(key)
  expect(listing.imageUrl).toBe(`/api/images/${key}`)

  // Editing other fields without imageKey keeps the existing photo.
  const kept = await call(`/api/agent/listings/${listing.id}`, {
    user: 'agent-photo',
    method: 'PATCH',
    body: listingBody({ title: 'Photo home in Selborne — edited' }),
  })
  expect((await kept.json()).listing.imageUrl).toBe(`/api/images/${key}`)
  expect(bucket.store.has(key)).toBe(true)

  // Setting imageKey to null removes the photo from the listing and storage.
  const removed = await call(`/api/agent/listings/${listing.id}`, {
    user: 'agent-photo',
    method: 'PATCH',
    body: listingBody({ title: 'Photo home in Selborne — edited', imageKey: null }),
  })
  expect((await removed.json()).listing.imageUrl).toBeNull()
  expect(bucket.store.has(key)).toBe(false)
  expect((await call(url)).status).toBe(404)

  const secondUpload = await call('/api/agent/images', {
    user: 'agent-photo',
    method: 'POST',
    body: jpegBytes,
    headers: { 'Content-Type': 'image/jpeg' },
  })
  const second = await secondUpload.json()
  await call(`/api/agent/listings/${listing.id}`, {
    user: 'agent-photo',
    method: 'PATCH',
    body: listingBody({ imageKey: second.key }),
  })
  const deleted = await call(`/api/agent/listings/${listing.id}`, {
    user: 'agent-photo',
    method: 'DELETE',
  })
  expect(deleted.status).toBe(200)
  expect(bucket.store.has(second.key)).toBe(false)
  expect((await call(`/api/listings/${listing.id}`)).status).toBe(404)
})

test('students enquire, book a spot and request viewings while agents manage the requests', async () => {
  await makeAgent('agent-flow', {
    fullName: 'Nomsa Dube',
    agencyName: 'Kuhle Student Living',
    paymentDetails: 'EcoCash: 077 000 0100\nBank: ZB Bank, account 01234567890',
  })
  await makeAgent('agent-other')
  await makeStudent('student-flow', { fullName: 'Tariro Moyo' })
  await makeStudent('student-other', { fullName: 'Blessing Ncube' })

  const listing = await makeListing('agent-flow', {
    title: 'Flow test bedsitter',
    priceUsd: 200,
    depositUsd: 200,
    agentFeeUsd: 100,
    roomsAvailable: 1,
    area: 'Selborne',
  })

  // Agents cannot send student requests; only students can book.
  expect(
    (
      await call('/api/requests', {
        user: 'agent-flow',
        method: 'POST',
        body: { type: 'enquiry', listingId: listing.id, message: 'Hello there' },
      })
    ).status,
  ).toBe(403)
  expect(
    (
      await call('/api/requests', {
        user: 'student-flow',
        method: 'POST',
        body: {
          type: 'booking',
          listingId: 'missing-listing',
        },
      })
    ).status,
  ).toBe(404)

  const enquiryResponse = await call('/api/requests', {
    user: 'student-flow',
    method: 'POST',
    body: {
      type: 'enquiry',
      listingId: listing.id,
      message: '  Is water included in the rent?  ',
    },
  })
  expect(enquiryResponse.status).toBe(201)
  const enquiry = (await enquiryResponse.json()).request
  expect(enquiry).toMatchObject({
    type: 'enquiry',
    status: 'new',
    message: 'Is water included in the rent?',
    listingTitle: 'Flow test bedsitter',
    listingArea: 'Selborne',
    listingPriceUsd: 200,
    listingDepositUsd: 200,
    listingAgentFeeUsd: 100,
    studentName: 'Tariro Moyo',
    studentPhone: '+263 77 000 0001',
    studentEmail: 'student-flow@example.test',
    listingExists: true,
  })
  expect(enquiry.agent).toMatchObject({
    agencyName: 'Kuhle Student Living',
    contactName: 'Nomsa Dube',
  })
  expect(enquiry.agent.paymentDetails).toBeUndefined()

  const bookingResponse = await call('/api/requests', {
    user: 'student-flow',
    method: 'POST',
    body: {
      type: 'booking',
      listingId: listing.id,
      message: 'I would like to move in next month.',
    },
  })
  expect(bookingResponse.status).toBe(201)
  const booking = (await bookingResponse.json()).request
  expect(booking).toMatchObject({ type: 'booking', status: 'pending' })
  // Payment instructions stay hidden until the agent confirms the booking.
  expect(booking.agent.paymentDetails).toBeUndefined()

  const viewingResponse = await call('/api/requests', {
    user: 'student-flow',
    method: 'POST',
    body: {
      type: 'viewing',
      listingId: listing.id,
      viewingDate: futureDate(5),
      viewingTime: '10:00',
      message: 'After my morning lecture.',
    },
  })
  expect(viewingResponse.status).toBe(201)
  const viewing = (await viewingResponse.json()).request
  expect(viewing).toMatchObject({
    type: 'viewing',
    status: 'pending',
    viewingTime: '10:00',
  })
  expect(viewing.viewingDate).toBe(futureDate(5))
  expect(viewing.agent.paymentDetails).toBeUndefined()

  // Validation for request types, dates, times and fields.
  for (const body of [
    { type: 'party', listingId: listing.id },
    { type: 'enquiry', listingId: listing.id, message: 'hi' },
    { type: 'enquiry', listingId: listing.id, message: 'x'.repeat(1001) },
    { type: 'booking', listingId: listing.id, message: 'x'.repeat(501) },
    { type: 'viewing', listingId: listing.id, viewingTime: '10:00' },
    { type: 'viewing', listingId: listing.id, viewingDate: '2020-01-01', viewingTime: '10:00' },
    { type: 'viewing', listingId: listing.id, viewingDate: '2026-02-31', viewingTime: '10:00' },
    { type: 'viewing', listingId: listing.id, viewingDate: futureDate(2), viewingTime: '10:30' },
    { type: 'viewing', listingId: listing.id, viewingDate: futureDate(2), viewingTime: '19:00' },
    { type: 'booking', listingId: listing.id, viewingDate: futureDate(2), viewingTime: '10:00' },
    { type: 'booking', listingId: listing.id, ownerSub: 'student-other' },
  ]) {
    expect(
      (
        await call('/api/requests', {
          user: 'student-flow',
          method: 'POST',
          body,
        })
      ).status,
    ).toBe(400)
  }

  // Requests are scoped to their student and to the listing's agent.
  const listFor = async (sub: string) => {
    const response = await call('/api/requests', { user: sub })
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    return ((await response.json()) as { requests: any[] }).requests
  }
  expect((await listFor('student-flow')).map((item) => item.id).sort()).toEqual(
    [enquiry.id, booking.id, viewing.id].sort(),
  )
  expect(await listFor('student-other')).toEqual([])
  expect((await listFor('agent-flow')).map((item) => item.id).sort()).toEqual(
    [enquiry.id, booking.id, viewing.id].sort(),
  )
  expect(await listFor('agent-other')).toEqual([])

  // Other users get "not found"; wrong-role actions are forbidden.
  const action = (
    user: string,
    id: string,
    actionName: string,
    envOverride?: Env,
  ) =>
    call(`/api/requests/${id}`, {
      user,
      method: 'PATCH',
      body: { action: actionName },
      envOverride,
    })
  expect((await action('student-other', booking.id, 'cancel')).status).toBe(404)
  expect((await action('agent-other', booking.id, 'confirm')).status).toBe(404)
  expect((await action('student-flow', booking.id, 'confirm')).status).toBe(403)
  expect((await action('student-flow', enquiry.id, 'respond')).status).toBe(403)
  expect((await action('student-flow', viewing.id, 'confirm')).status).toBe(403)

  // Enquiries: respond, then close. Repeating a handled action conflicts.
  const replied = await action('agent-flow', enquiry.id, 'respond')
  expect(replied.status).toBe(200)
  expect((await replied.json()).request.status).toBe('replied')
  expect((await action('agent-flow', enquiry.id, 'respond')).status).toBe(409)
  const closed = await action('agent-flow', enquiry.id, 'close')
  expect(closed.status).toBe(200)
  expect((await closed.json()).request.status).toBe('closed')
  expect((await action('agent-flow', enquiry.id, 'close')).status).toBe(409)

  // Confirm the booking: the last spot is taken.
  const confirmed = await action('agent-flow', booking.id, 'confirm')
  expect(confirmed.status).toBe(200)
  const confirmedBody = (await confirmed.json()).request
  expect(confirmedBody.status).toBe('confirmed')
  expect(confirmedBody.agent.paymentDetails).toContain('EcoCash')
  const afterConfirm = (await (await call(`/api/listings/${listing.id}`)).json())
    .listing
  expect(afterConfirm.roomsAvailable).toBe(0)
  expect((await call('/api/listings?q=Flow%20test%20bedsitter')).status).toBe(200)
  expect(
    ((await (await call('/api/listings?q=Flow%20test%20bedsitter')).json())
      .listings as unknown[]).length,
  ).toBe(0)

  // No new booking is possible once no spots are left.
  const fullBooking = await call('/api/requests', {
    user: 'student-other',
    method: 'POST',
    body: { type: 'booking', listingId: listing.id },
  })
  expect(fullBooking.status).toBe(409)
  expect((await fullBooking.json()).error).toContain('fully booked')

  // Confirm viewing, then mark it as completed. A completed viewing cannot be cancelled.
  const confirmedViewing = await action('agent-flow', viewing.id, 'confirm')
  expect(confirmedViewing.status).toBe(200)
  expect((await confirmedViewing.json()).request.status).toBe('confirmed')
  expect((await action('student-flow', viewing.id, 'complete')).status).toBe(403)
  const completedViewing = await action('agent-flow', viewing.id, 'complete')
  expect(completedViewing.status).toBe(200)
  expect((await completedViewing.json()).request.status).toBe('completed')
  expect((await action('student-flow', viewing.id, 'cancel')).status).toBe(409)

  // A pending viewing can be cancelled by the student.
  const secondViewing = (
    await (
      await call('/api/requests', {
        user: 'student-other',
        method: 'POST',
        body: {
          type: 'viewing',
          listingId: listing.id,
          viewingDate: futureDate(6),
          viewingTime: '14:00',
        },
      })
    ).json()
  ).request
  const cancelledViewing = await action('student-other', secondViewing.id, 'cancel')
  expect(cancelledViewing.status).toBe(200)
  expect((await cancelledViewing.json()).request.status).toBe('cancelled')
  expect((await action('student-other', secondViewing.id, 'cancel')).status).toBe(409)

  // Cancelling a confirmed booking returns the spot to the listing.
  const cancelledBooking = await action('student-flow', booking.id, 'cancel')
  expect(cancelledBooking.status).toBe(200)
  expect((await cancelledBooking.json()).request.status).toBe('cancelled')
  expect(
    (await (await call(`/api/listings/${listing.id}`)).json()).listing
      .roomsAvailable,
  ).toBe(1)
  expect((await action('student-flow', booking.id, 'cancel')).status).toBe(409)

  // Two pending bookings compete for the last spot: one is confirmed, the other cannot be.
  const firstPending = (
    await (
      await call('/api/requests', {
        user: 'student-flow',
        method: 'POST',
        body: { type: 'booking', listingId: listing.id },
      })
    ).json()
  ).request
  const secondPending = (
    await (
      await call('/api/requests', {
        user: 'student-other',
        method: 'POST',
        body: { type: 'booking', listingId: listing.id },
      })
    ).json()
  ).request
  expect((await action('agent-flow', firstPending.id, 'confirm')).status).toBe(200)
  const noSpot = await action('agent-flow', secondPending.id, 'confirm')
  expect(noSpot.status).toBe(409)
  expect((await noSpot.json()).error).toContain('No spots are left')
  expect(
    (await listFor('agent-flow')).find((item) => item.id === secondPending.id)
      ?.status,
  ).toBe('pending')
  const declined = await action('agent-flow', secondPending.id, 'decline')
  expect(declined.status).toBe(200)
  expect((await declined.json()).request.status).toBe('declined')

  // A listing with an open booking cannot be deleted. Resolve it, then delete.
  const blocked = await call(`/api/agent/listings/${listing.id}`, {
    user: 'agent-flow',
    method: 'DELETE',
  })
  expect(blocked.status).toBe(409)
  expect((await blocked.json()).error).toContain('Resolve open')
  const agentCancelled = await action('agent-flow', firstPending.id, 'cancel')
  expect(agentCancelled.status).toBe(200)
  expect(
    (await (await call(`/api/listings/${listing.id}`)).json()).listing
      .roomsAvailable,
  ).toBe(1)
  const deleted = await call(`/api/agent/listings/${listing.id}`, {
    user: 'agent-flow',
    method: 'DELETE',
  })
  expect(deleted.status).toBe(200)

  // Past requests keep their snapshot and remain manageable by the agent.
  const history = await listFor('student-flow')
  expect(history.find((item) => item.id === booking.id)).toMatchObject({
    status: 'cancelled',
    listingTitle: 'Flow test bedsitter',
    listingDepositUsd: 200,
    listingAgentFeeUsd: 100,
    listingExists: false,
  })
}, 30_000)

test('cross-origin writes, missing database, malformed JSON and oversized bodies are refused', async () => {
  await makeStudent('student-guard')
  const before = await call('/api/requests', { user: 'student-guard' })

  expect(
    (
      await call('/api/requests', {
        user: 'student-guard',
        method: 'POST',
        body: { type: 'enquiry', listingId: 'x', message: 'Hello there' },
        origin: 'https://foreign.example',
      })
    ).status,
  ).toBe(403)
  expect(
    (
      await call('/api/requests', {
        user: 'student-guard',
        method: 'POST',
        body: { type: 'enquiry', listingId: 'x', message: 'Hello there' },
        origin: null,
      })
    ).status,
  ).toBe(403)
  expect(
    (
      await call('/api/profile', {
        user: 'student-guard',
        method: 'PUT',
        body: { fullName: 'X Y', phone: '+263 77 000 0000' },
        origin: 'https://foreign.example',
      })
    ).status,
  ).toBe(403)

  const malformed = await call('/api/profile', {
    user: 'student-guard',
    method: 'PUT',
    body: 'not JSON',
    headers: { 'Content-Type': 'application/json' },
  })
  expect(malformed.status).toBe(400)

  const oversized = await call('/api/requests', {
    user: 'student-guard',
    method: 'POST',
    body: JSON.stringify({
      type: 'enquiry',
      listingId: 'x',
      message: 'x'.repeat(5 * 1024 * 1024),
    }),
    headers: { 'Content-Type': 'application/json' },
  })
  expect(oversized.status).toBe(413)

  const noDb = await call('/api/requests', {
    user: 'student-guard',
    envOverride: { ...env, DB: undefined },
  })
  expect(noDb.status).toBe(503)
  expect(
    (
      await dbBody(() =>
        call('/api/requests', {
          user: 'student-guard',
          envOverride: { ...env, DB: undefined },
        }),
      )
    ).error,
  ).toContain('still being set up')

  // The guard requests did not change this student's data.
  expect(
    ((await (await before).json()) as { requests: unknown[] }).requests,
  ).toHaveLength(0)
})

async function dbBody(resolve: () => Promise<TestResponse>) {
  return (await resolve()).json()
}

test('local preview seeds demo data and switches between two clearly labelled demo accounts', async () => {
  const localEnv: Env = {
    DB: env.DB,
    FILES: env.FILES,
    ASSETS: env.ASSETS,
  }
  const localApp = createApp()
  const localCall = (
    path: string,
    init: RequestInit = {},
    origin = 'http://localhost:5173',
  ): Promise<TestResponse> =>
    localApp.request(
      `${origin}${path}`,
      {
        ...init,
        headers: {
          ...(init.body ? { 'Content-Type': 'application/json', Origin: origin } : {}),
          ...(init.headers ?? {}),
        },
      },
      localEnv,
    ) as unknown as Promise<TestResponse>

  const studentSession = await (await localCall('/api/session')).json()
  expect(studentSession).toMatchObject({
    mode: 'local',
    database: true,
    user: { sub: 'local-student' },
    profile: {
      role: 'student',
      fullName: 'Tariro Moyo',
      agencyName: null,
      paymentDetails: null,
    },
  })

  const listings = (await (await localCall('/api/listings')).json()).listings
  // This test shares its database with the hosted-flow tests, so check the
  // six seeded demo homes by their fixed ids rather than the full result.
  expect(
    listings
      .map((item: any) => item.id as string)
      .filter((id: string) => id.startsWith('demo-'))
      .sort(),
  ).toEqual([
    'demo-ascot',
    'demo-bradfield',
    'demo-famona',
    'demo-hillside',
    'demo-parklands',
    'demo-selborne',
  ])
  expect(listings.find((item: any) => item.id === 'demo-ascot')).toMatchObject({
    imageUrl: '/demo/room-1.jpg',
    priceUsd: 180,
    depositUsd: 180,
    agentFeeUsd: 90,
  })

  const studentRequests = (await (await localCall('/api/requests')).json())
    .requests
  expect(studentRequests).toHaveLength(2)
  expect(studentRequests.map((item: any) => item.type).sort()).toEqual([
    'booking',
    'viewing',
  ])
  expect(
    studentRequests.find((item: any) => item.id === 'demo-request-booking'),
  ).toMatchObject({ listingPriceUsd: 220, listingDepositUsd: 220, listingAgentFeeUsd: 110 })
  expect(
    studentRequests.find((item: any) => item.id === 'demo-request-viewing'),
  ).toMatchObject({ listingPriceUsd: 180, listingDepositUsd: 180, listingAgentFeeUsd: 90 })

  // Local identity switching is same-origin only and sets an HttpOnly cookie.
  const foreign = await localCall('/api/demo/identity', {
    method: 'POST',
    body: JSON.stringify({ identity: 'agent' }),
    headers: { Origin: 'https://foreign.example' },
  })
  expect(foreign.status).toBe(403)
  // The demo switch route does not exist on a non-loopback host at all.
  expect(
    (
      await localCall(
        '/api/demo/identity',
        { method: 'POST', body: JSON.stringify({ identity: 'agent' }) },
        'https://foreign.example',
      )
    ).status,
  ).toBe(404)
  const switched = await localCall('/api/demo/identity', {
    method: 'POST',
    body: JSON.stringify({ identity: 'agent' }),
  })
  expect(switched.status).toBe(200)
  const cookie = switched.headers.get('Set-Cookie') ?? ''
  expect(cookie).toContain('campuskey_demo=agent')
  expect(cookie).toContain('HttpOnly')

  const agentSession = await (
    await localCall('/api/session', {
      headers: { Cookie: 'campuskey_demo=agent' },
    })
  ).json()
  expect(agentSession).toMatchObject({
    mode: 'local',
    user: { sub: 'local-agent' },
    profile: {
      role: 'agent',
      fullName: 'Nomsa Dube',
      agencyName: 'Kuhle Student Living',
    },
  })
  expect(agentSession.profile.paymentDetails).toContain('EcoCash')

  const agentRequests = await localCall('/api/requests', {
    headers: { Cookie: 'campuskey_demo=agent' },
  })
  expect(agentRequests.status).toBe(200)
  expect((await agentRequests.json()).requests).toHaveLength(2)

  // Unknown identities fall back to the student demo.
  expect(
    await currentUser(new Request('http://localhost:5173/'), {
      ...localEnv,
      APP_ORIGIN: 'https://app.example.test',
    } as Env),
  ).toBeNull()
  expect(
    await currentUser(new Request('http://localhost:5173/'), localEnv),
  ).toMatchObject({ sub: 'local-student' })
  expect(
    await currentUser(new Request('https://app.example.test/'), localEnv),
  ).toBeNull()
  expect(
    await currentUser(
      new Request('http://localhost:5173/', {
        headers: { Cookie: 'campuskey_demo=agent' },
      }),
      localEnv,
    ),
  ).toMatchObject({ sub: 'local-agent' })
})
