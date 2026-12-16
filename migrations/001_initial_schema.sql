-- CampusKey application schema. Demo records are intentionally not included.
CREATE TABLE IF NOT EXISTS profiles (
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
);
CREATE TABLE IF NOT EXISTS listings (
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
);
CREATE INDEX IF NOT EXISTS listings_agent_created ON listings(agent_sub, created_at DESC);
CREATE INDEX IF NOT EXISTS listings_available ON listings(rooms_available, price_usd);
CREATE TABLE IF NOT EXISTS requests (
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
);
CREATE INDEX IF NOT EXISTS requests_student_created ON requests(student_sub, created_at DESC);
CREATE INDEX IF NOT EXISTS requests_agent_created ON requests(agent_sub, created_at DESC);
CREATE INDEX IF NOT EXISTS requests_listing ON requests(listing_id);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS blocked_accounts (
  sub_hash TEXT PRIMARY KEY,
  deleted_at BIGINT NOT NULL
);
