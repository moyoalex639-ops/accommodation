export const ROOM_TYPES = [
  'Single room',
  'Shared room',
  'Bedsitter',
  'Studio',
  'Whole apartment',
] as const

export type RoomType = (typeof ROOM_TYPES)[number]

export function isRoomType(value: unknown): value is RoomType {
  return (
    typeof value === 'string' &&
    (ROOM_TYPES as readonly string[]).includes(value)
  )
}

export const AMENITY_OPTIONS = [
  'Wi-Fi',
  'Water',
  'Electricity',
  'Backup power',
  'Security',
  'Furnished',
  'Kitchen',
  'Laundry',
  'Parking',
  'Near kombi route',
] as const

export const AREA_SUGGESTIONS = [
  'Ascot',
  'Bradfield',
  'Famona',
  'Hillside',
  'Parklands',
  'Selborne',
  'Suburbs',
  'City Centre',
] as const

export type Role = 'student' | 'agent' | 'admin'

export type Profile = {
  role: Role
  fullName: string
  phone: string
  dateOfBirth: string | null
  agencyName: string | null
  paymentDetails: string | null
  marketingOptIn: boolean
  createdAt: number
  updatedAt: number
}

export type AgentContact = {
  agencyName: string
  contactName: string
  phone: string
  /** Only sent to the student who made a booking request. */
  paymentDetails?: string | null
}

export type Listing = {
  id: string
  title: string
  description: string
  area: string
  address: string
  distanceKm: number
  roomType: RoomType
  priceUsd: number
  depositUsd: number
  agentFeeUsd: number
  roomsAvailable: number
  amenities: string[]
  imageKey: string | null
  imageUrl: string | null
  attachmentKeys: string[]
  createdAt: number
  updatedAt: number
  agent: AgentContact
}

export type RequestType = 'enquiry' | 'booking' | 'viewing'

export type RequestStatus =
  | 'new'
  | 'pending'
  | 'confirmed'
  | 'replied'
  | 'closed'
  | 'declined'
  | 'cancelled'
  | 'completed'

export type AccommodationRequest = {
  id: string
  type: RequestType
  status: RequestStatus
  listingId: string
  listingTitle: string
  listingArea: string
  listingPriceUsd: number
  listingDepositUsd: number
  listingAgentFeeUsd: number
  listingImageUrl: string | null
  listingExists: boolean
  message: string
  viewingDate: string | null
  viewingTime: string | null
  studentName: string
  studentPhone: string
  studentEmail: string | null
  agent: AgentContact
  createdAt: number
  updatedAt: number
}

export type Session = {
  user: { sub: string; name?: string; email?: string; email_verified?: boolean } | null
  mode: 'local' | 'neon' | 'setup'
  database: boolean
  profile: Profile | null
}
