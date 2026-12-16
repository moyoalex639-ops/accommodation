import type { DbPool } from './db'

const DEMO_AGENT = 'local-agent'
const DEMO_STUDENT = 'local-student'

const listings = [
  {
    id: 'demo-ascot',
    title: 'Sunlit single room in Ascot',
    area: 'Ascot',
    address: '12 Fife Street, Ascot',
    distance: 1.2,
    type: 'Single room',
    price: 180,
    deposit: 180,
    agentFee: 90,
    spots: 2,
    image: 'demo/room-1.jpg',
    amenities: ['Wi-Fi', 'Water', 'Electricity', 'Security', 'Furnished', 'Kitchen'],
    description:
      'A quiet, furnished room in a secure family home a short walk from campus. The room has a study desk, wardrobe and its own window. Water and electricity are included, and the kitchen is shared with two other students.',
  },
  {
    id: 'demo-selborne',
    title: 'Modern bedsitter near NUST gate',
    area: 'Selborne',
    address: '4 Cecil Avenue, Selborne',
    distance: 0.8,
    type: 'Bedsitter',
    price: 220,
    deposit: 220,
    agentFee: 110,
    spots: 1,
    image: 'demo/room-2.jpg',
    amenities: ['Wi-Fi', 'Water', 'Electricity', 'Kitchen', 'Security', 'Parking'],
    description:
      'A neat bedsitter with a kitchenette and a small lounge area. It is the closest listing to the NUST main gate and comes with a prepaid meter, a locking gate and a parking space. Best for a student who likes their own space.',
  },
  {
    id: 'demo-hillside',
    title: 'Shared student house on Hillside',
    area: 'Hillside',
    address: '23 Leander Avenue, Hillside',
    distance: 2.1,
    type: 'Shared room',
    price: 110,
    deposit: 110,
    agentFee: 60,
    spots: 4,
    image: 'demo/room-3.jpg',
    amenities: ['Water', 'Electricity', 'Security', 'Furnished', 'Kitchen', 'Laundry'],
    description:
      'A bright shared room with a bed and desk for each student. The house has a shared kitchen, a washing area and a lock-up gate. Rent is the lowest around campus and includes water. Electricity is split evenly between housemates.',
  },
  {
    id: 'demo-famona',
    title: 'Quiet studio in Famona',
    area: 'Famona',
    address: '9 Thornton Avenue, Famona',
    distance: 1.8,
    type: 'Studio',
    price: 260,
    deposit: 260,
    agentFee: 130,
    spots: 1,
    image: 'demo/room-4.jpg',
    amenities: ['Wi-Fi', 'Water', 'Electricity', 'Backup power', 'Security', 'Kitchen', 'Parking'],
    description:
      'A calm studio with its own kitchen, bathroom and study corner. Backup power keeps the lights and Wi-Fi on during load shedding. The property is in a quiet street with a secure wall and remote gate.',
  },
  {
    id: 'demo-bradfield',
    title: 'Budget room in Bradfield',
    area: 'Bradfield',
    address: '18 Haddon Avenue, Bradfield',
    distance: 2.6,
    type: 'Single room',
    price: 140,
    deposit: 140,
    agentFee: 70,
    spots: 3,
    image: 'demo/room-5.jpg',
    amenities: ['Water', 'Electricity', 'Furnished', 'Kitchen', 'Near kombi route'],
    description:
      'A simple, clean room for a student who wants a low monthly rent. The house is a short walk from the Ascot kombi route and has a shared kitchen and bathroom. Water is included and there is a borehole for backup.',
  },
  {
    id: 'demo-parklands',
    title: 'Whole flat for four students',
    area: 'Parklands',
    address: '7 Oak Avenue, Parklands',
    distance: 2.9,
    type: 'Whole apartment',
    price: 480,
    deposit: 480,
    agentFee: 240,
    spots: 1,
    image: 'demo/room-6.jpg',
    amenities: ['Wi-Fi', 'Water', 'Electricity', 'Backup power', 'Security', 'Furnished', 'Kitchen', 'Parking'],
    description:
      'A furnished two-bedroom flat that is ideal for a group of four friends. It has a lounge, a full kitchen, a balcony and a solar backup system. One group books the whole flat and pays the monthly rent directly to the agent.',
  },
] as const

export async function ensureDemoData(db: DbPool): Promise<void> {
  const { rows: seededRows } = await db.query<{ value: string }>(
    "SELECT value FROM meta WHERE key = 'demo_seeded'",
  )
  const seeded = seededRows[0]
  if (seeded) {
    for (const listing of listings) {
      await db.query(
        `UPDATE listings SET deposit_usd = $1, agent_fee_usd = $2
         WHERE id = $3 AND deposit_usd = 0 AND agent_fee_usd = 0`,
        [listing.deposit, listing.agentFee, listing.id],
      )
    }
    await db.query(
      `UPDATE requests SET listing_deposit_usd = 220, listing_agent_fee_usd = 110
       WHERE id = 'demo-request-booking' AND listing_deposit_usd = 0 AND listing_agent_fee_usd = 0`,
    )
    await db.query(
      `UPDATE requests SET listing_deposit_usd = 180, listing_agent_fee_usd = 90
       WHERE id = 'demo-request-viewing' AND listing_deposit_usd = 0 AND listing_agent_fee_usd = 0`,
    )
    return
  }

  const now = Date.now()
  await db.query(
    'INSERT INTO meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING',
    ['demo_seeded', String(now)],
  )
  await db.query(
    `INSERT INTO profiles
      (sub, role, full_name, phone, agency_name, payment_details, created_at, updated_at)
     VALUES ($1, 'student', $2, $3, NULL, NULL, $4, $5)
     ON CONFLICT (sub) DO NOTHING`,
    [DEMO_STUDENT, 'Tariro Moyo', '+263 77 000 0001', now, now],
  )
  await db.query(
    `INSERT INTO profiles
      (sub, role, full_name, phone, agency_name, payment_details, created_at, updated_at)
     VALUES ($1, 'agent', $2, $3, $4, $5, $6, $7)
     ON CONFLICT (sub) DO NOTHING`,
    [
      DEMO_AGENT,
      'Nomsa Dube',
      '+263 77 000 0100',
      'Kuhle Student Living',
      'EcoCash: 077 000 0100 (Kuhle Student Living)\nBank transfer: ZB Bank, account 01234567890\nCash: pay at the office on check-in.\n\nPay only after the agent confirms your booking. Always ask for a receipt.',
      now,
      now,
    ],
  )

  for (let i = 0; i < listings.length; i++) {
    const listing = listings[i]
    const created = now - (i + 1) * 3_600_000
    await db.query(
      `INSERT INTO listings
        (id, agent_sub, title, description, area, address, distance_km, room_type,
         price_usd, deposit_usd, agent_fee_usd, rooms_available, amenities, image_key, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       ON CONFLICT (id) DO NOTHING`,
      [
        listing.id,
        DEMO_AGENT,
        listing.title,
        listing.description,
        listing.area,
        listing.address,
        listing.distance,
        listing.type,
        listing.price,
        listing.deposit,
        listing.agentFee,
        listing.spots,
        JSON.stringify(listing.amenities),
        listing.image,
        created,
        created,
      ],
    )
  }

  const viewingDate = new Date(now + 3 * 86_400_000).toISOString().slice(0, 10)
  await db.query(
    `INSERT INTO requests
      (id, type, status, listing_id, listing_title, listing_area, listing_price_usd,
       listing_deposit_usd, listing_agent_fee_usd,
       agent_sub, student_sub, student_name, student_phone, student_email, message,
       viewing_date, viewing_time, created_at, updated_at)
     VALUES ($1, 'booking', 'pending', 'demo-selborne', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NULL, NULL, $13, $14)
     ON CONFLICT (id) DO NOTHING`,
    [
      'demo-request-booking',
      'Modern bedsitter near NUST gate',
      'Selborne',
      220,
      220,
      110,
      DEMO_AGENT,
      DEMO_STUDENT,
      'Tariro Moyo',
      '+263 77 000 0001',
      'tariro@campuskey.demo',
      'I would like to book a spot from the start of next month.',
      now - 1_800_000,
      now - 1_800_000,
    ],
  )
  await db.query(
    `INSERT INTO requests
      (id, type, status, listing_id, listing_title, listing_area, listing_price_usd,
       listing_deposit_usd, listing_agent_fee_usd,
       agent_sub, student_sub, student_name, student_phone, student_email, message,
       viewing_date, viewing_time, created_at, updated_at)
     VALUES ($1, 'viewing', 'pending', 'demo-ascot', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
     ON CONFLICT (id) DO NOTHING`,
    [
      'demo-request-viewing',
      'Sunlit single room in Ascot',
      'Ascot',
      180,
      180,
      90,
      DEMO_AGENT,
      DEMO_STUDENT,
      'Tariro Moyo',
      '+263 77 000 0001',
      'tariro@campuskey.demo',
      'I can come after my morning lecture.',
      viewingDate,
      '10:00',
      now - 900_000,
      now - 900_000,
    ],
  )
}
