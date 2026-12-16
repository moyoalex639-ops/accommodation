import {
  useCallback,
  useEffect,
  useId,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from 'react'
import {
  AMENITY_OPTIONS,
  AREA_SUGGESTIONS,
  ROOM_TYPES,
  type AccommodationRequest,
  type Listing,
  type Profile,
  type RequestType,
  type RoomType,
} from '../../shared/types'
import {
  api,
  errorMessage,
  formatDate,
  formatViewing,
  initials,
  money,
  spotsLabel,
} from '../api'
import {
  EmptyState,
  HoldToConfirm,
  Modal,
  PageLoader,
  ProfileForm,
  SelectMenu,
  StatusBadge,
  TypePill,
  usePillGlide,
  type ProfileValues,
} from '../components'
import { useApp } from '../context'
import {
  IconBed,
  IconChat,
  IconEdit,
  IconHome,
  IconMail,
  IconPhone,
  IconPlus,
  IconTrash,
  IconWallet,
} from '../icons'
import { imageUrlFor } from '../../shared/images'

type Tab = 'listings' | 'requests' | 'settings'
type RequestFilter = 'all' | 'needs' | RequestType
type RequestAction = 'confirm' | 'decline' | 'cancel' | 'complete' | 'respond' | 'close'

const REQUEST_FILTERS: { value: RequestFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'needs', label: 'Needs action' },
  { value: 'booking', label: 'Bookings' },
  { value: 'viewing', label: 'Viewings' },
  { value: 'enquiry', label: 'Enquiries' },
]

function isNeedsAction(request: AccommodationRequest): boolean {
  return ['new', 'pending'].includes(request.status)
}

export function AgentDashboard({ profile }: { profile: Profile }) {
  const { refreshSession, toast } = useApp()
  const [tab, setTab] = useState<Tab>('listings')
  const [listings, setListings] = useState<Listing[]>([])
  const [requests, setRequests] = useState<AccommodationRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [requestFilter, setRequestFilter] = useState<RequestFilter>('all')
  const [editingListing, setEditingListing] = useState<Listing | 'new' | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [confirmAction, setConfirmAction] = useState<{
    requestId: string
    action: 'decline' | 'cancel'
  } | null>(null)
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null)
  const requestFilterGlide = usePillGlide(
    requestFilter,
    REQUEST_FILTERS.length,
  )

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true)
      try {
        const [listingResult, requestResult] = await Promise.all([
          api<{ listings: Listing[] }>('/api/agent/listings'),
          api<{ requests: AccommodationRequest[] }>('/api/requests'),
        ])
        setListings(listingResult.listings)
        setRequests(requestResult.requests)
        setError('')
      } catch (err) {
        if (silent) toast(errorMessage(err), 'error')
        else setError(errorMessage(err))
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [toast],
  )

  useEffect(() => {
    void load()
  }, [load])

  const openCount = requests.filter(isNeedsAction).length
  const liveListings = listings.filter((listing) => listing.roomsAvailable > 0).length
  const confirmedBookings = requests.filter(
    (request) => request.type === 'booking' && request.status === 'confirmed',
  ).length
  const upcomingViewings = requests.filter(
    (request) =>
      request.type === 'viewing' &&
      ['pending', 'confirmed'].includes(request.status),
  ).length

  const visibleRequests =
    requestFilter === 'all'
      ? requests
      : requestFilter === 'needs'
        ? requests.filter(isNeedsAction)
        : requests.filter((request) => request.type === requestFilter)

  async function saveSettings(values: ProfileValues) {
    await api('/api/profile', {
      method: 'PUT',
      body: JSON.stringify({
        fullName: values.fullName,
        phone: values.phone,
        agencyName: values.agencyName,
        paymentDetails: values.paymentDetails,
        marketingOptIn: values.marketingOptIn ?? false,
      }),
    })
    await refreshSession()
    toast('Agency details saved.', 'success')
  }

  async function deleteListing(id: string) {
    if (deleting) return
    setDeleting(true)
    try {
      await api(`/api/agent/listings/${id}`, { method: 'DELETE' })
      setDeleteTarget(null)
      toast('Listing deleted.', 'success')
      await load(true)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setDeleting(false)
    }
  }

  async function act(request: AccommodationRequest, action: RequestAction) {
    if (busyRequestId) return
    setBusyRequestId(request.id)
    try {
      await api(`/api/requests/${request.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      })
      setConfirmAction(null)
      const confirmedBooking = request.type === 'booking' && request.status === 'confirmed'
      const messages: Record<RequestAction, string> = {
        confirm:
          request.type === 'booking'
            ? 'Booking confirmed. The spot is now held for the student.'
            : 'Viewing confirmed.',
        decline: 'Request declined. The student can see the update.',
        cancel: confirmedBooking
          ? 'Booking cancelled. The spot is available again.'
          : 'Request cancelled.',
        complete: 'Viewing marked as completed.',
        respond: 'Enquiry marked as replied.',
        close: 'Enquiry closed.',
      }
      toast(messages[action], 'success')
      await load(true)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusyRequestId(null)
    }
  }

  function requestActions(request: AccommodationRequest): ReactNode {
    const busy = busyRequestId === request.id
    const direct = (action: RequestAction, label: string, primary = false) => (
      <button
        type="button"
        className={`btn btn-small ${primary ? 'btn-primary' : 'btn-outline'}`}
        disabled={busy}
        onClick={() => void act(request, action)}
      >
        {label}
      </button>
    )
    const dangerous = (
      action: 'decline' | 'cancel',
      label: string,
    ) => (
      <button
        type="button"
        className="btn btn-small btn-quiet danger-text"
        disabled={busy}
        onClick={() => setConfirmAction({ requestId: request.id, action })}
      >
        {label}
      </button>
    )

    if (request.type === 'enquiry') {
      if (request.status === 'new')
        return (
          <>
            {direct('respond', 'Mark as replied', true)}
            {direct('close', 'Close')}
          </>
        )
      if (request.status === 'replied') return direct('close', 'Close enquiry')
      return null
    }

    if (request.type === 'booking') {
      if (request.status === 'pending')
        return (
          <>
            {direct('confirm', 'Confirm booking', true)}
            {dangerous('decline', 'Decline')}
          </>
        )
      if (request.status === 'confirmed') return dangerous('cancel', 'Cancel booking')
      return null
    }

    if (request.status === 'pending')
      return (
        <>
          {direct('confirm', 'Confirm viewing', true)}
          {dangerous('decline', 'Decline')}
        </>
      )
    if (request.status === 'confirmed')
      return (
        <>
          {direct('complete', 'Mark as completed', true)}
          {dangerous('cancel', 'Cancel viewing')}
        </>
      )
    return null
  }

  function confirmText(request: AccommodationRequest, action: 'decline' | 'cancel') {
    if (action === 'decline')
      return request.type === 'booking'
        ? 'Decline this booking request? The student will see that no spot is held for them.'
        : 'Decline this viewing request? The student will see that the time is not available.'
    if (request.type === 'booking')
      return 'Cancel this confirmed booking? The spot will be released to other students.'
    return 'Cancel this viewing? The student will see that it was cancelled.'
  }

  return (
    <div className="dashboard-page agent-page container">
      <div className="dashboard-head">
        <div>
          <span className="eyebrow">Agent workspace</span>
          <h1>{profile.agencyName ?? profile.fullName}</h1>
          <p className="dashboard-lead">
            List your homes, answer students and confirm requests. Students pay
            you directly — CampusKey does not collect rent or deposits.
          </p>
        </div>
        <div className="head-actions">
          <button
            type="button"
            className="btn btn-clay"
            onClick={() => {
              setTab('listings')
              setEditingListing('new')
            }}
          >
            <IconPlus size={18} /> Add a home
          </button>
        </div>
      </div>

      <div className="mini-stats four">
        <div className="mini-stat">
          <span>Live listings</span>
          <strong>{liveListings}</strong>
          <small>of {listings.length} listed</small>
        </div>
        <div className="mini-stat highlight">
          <span>Needs action</span>
          <strong>{openCount}</strong>
          <small>New enquiries and pending requests</small>
        </div>
        <div className="mini-stat">
          <span>Confirmed bookings</span>
          <strong>{confirmedBookings}</strong>
          <small>Collect payment directly</small>
        </div>
        <div className="mini-stat">
          <span>Viewings in progress</span>
          <strong>{upcomingViewings}</strong>
          <small>Pending or confirmed</small>
        </div>
      </div>

      <div className="workspace-tabs" role="tablist" aria-label="Agent workspace">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'listings'}
          className={`workspace-tab${tab === 'listings' ? ' active' : ''}`}
          onClick={() => setTab('listings')}
        >
          Listings <span>{listings.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'requests'}
          className={`workspace-tab${tab === 'requests' ? ' active' : ''}`}
          onClick={() => setTab('requests')}
        >
          Requests
          {openCount > 0 && <span className="tab-count">{openCount}</span>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'settings'}
          className={`workspace-tab${tab === 'settings' ? ' active' : ''}`}
          onClick={() => setTab('settings')}
        >
          Agency settings
        </button>
      </div>

      {error && (
        <div className="error-panel" role="alert">
          <p>{error}</p>
          <button
            type="button"
            className="btn btn-primary btn-small"
            onClick={() => void load()}
          >
            Try again
          </button>
        </div>
      )}

      {loading ? (
        <PageLoader label="Opening your workspace…" />
      ) : tab === 'listings' ? (
        <section aria-label="Your listings">
          {listings.length === 0 ? (
            <EmptyState icon={<IconHome size={28} />} title="No homes listed yet.">
              <p>
                Add your first student home with a photo, rent and its location.
                It will appear in student searches straight away.
              </p>
              <button
                type="button"
                className="btn btn-primary btn-small"
                onClick={() => setEditingListing('new')}
              >
                <IconPlus size={16} /> Add your first home
              </button>
            </EmptyState>
          ) : (
            <div className="agent-listings">
              {listings.map((listing, index) => (
                <article
                  className="agent-listing-card"
                  key={listing.id}
                  style={{ animationDelay: `${Math.min(index, 8) * 55}ms` }}
                >
                  <div className="agent-listing-thumb">
                    {listing.imageUrl ? (
                      <img src={listing.imageUrl} alt="" />
                    ) : (
                      <span>
                        <IconBed size={28} />
                      </span>
                    )}
                  </div>
                  <div className="agent-listing-info">
                    <div className="agent-listing-top">
                      <h3>{listing.title}</h3>
                      <span className={`status-badge ${listing.roomsAvailable > 0 ? 'tone-positive' : 'tone-neutral'}`}>
                        {listing.roomsAvailable > 0 ? 'Live' : 'Paused'}
                      </span>
                    </div>
                    <p className="request-sub">
                      {listing.area} · {listing.roomType} ·{' '}
                      {Number(listing.distanceKm.toFixed(1))} km to NUST
                    </p>
                    <div className="agent-listing-meta">
                      <span className="agent-price">
                        <strong>{money(listing.priceUsd)}</strong> / month
                      </span>
                      <span>Deposit {money(listing.depositUsd)}</span>
                      <span>Agent fee {money(listing.agentFeeUsd)}</span>
                      <span>
                        {listing.roomsAvailable > 0
                          ? spotsLabel(listing.roomsAvailable)
                          : 'No spots open — hidden from available search'}
                      </span>
                      <span>Updated {formatDate(listing.updatedAt)}</span>
                    </div>
                  </div>
                  <div className="agent-listing-actions">
                    <button
                      type="button"
                      className="btn btn-small btn-outline"
                      onClick={() => setEditingListing(listing)}
                    >
                      <IconEdit size={15} /> Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-small btn-quiet danger-text"
                      onClick={() => setDeleteTarget(listing.id)}
                    >
                      <IconTrash size={15} /> Delete
                    </button>
                  </div>
                  {deleteTarget === listing.id && (
                    <div className="confirm-box" role="group" aria-label="Confirm delete">
                      <div>
                        <strong>Delete “{listing.title}”?</strong>
                        <span>
                          Hold the red button to delete. This cannot be undone.
                          Resolve open booking or viewing requests first.
                        </span>
                      </div>
                      <div className="confirm-actions">
                        <button
                          type="button"
                          className="btn btn-small btn-quiet"
                          onClick={() => setDeleteTarget(null)}
                          disabled={deleting}
                        >
                          Keep it
                        </button>
                        <HoldToConfirm
                          className="btn-small btn-danger"
                          onConfirm={() => void deleteListing(listing.id)}
                          busy={deleting}
                          label="Hold to delete"
                          busyLabel="Deleting…"
                          icon={<IconTrash size={15} />}
                        />
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      ) : tab === 'requests' ? (
        <section aria-label="Student requests">
          {requests.length === 0 ? (
            <EmptyState icon={<IconChat size={28} />} title="No student requests yet.">
              <p>
                When a student sends an enquiry, books a spot or asks for a
                viewing, it will appear here.
              </p>
            </EmptyState>
          ) : (
            <>
              <div
                className="filter-row pill-glide-group"
                role="tablist"
                aria-label="Filter requests"
                ref={requestFilterGlide.ref}
                data-pill-ready={requestFilterGlide.ready ? 'true' : 'false'}
              >
                <span
                  className="pill-glide"
                  style={requestFilterGlide.style}
                  aria-hidden="true"
                />
                {REQUEST_FILTERS.map((item) => {
                  const count =
                    item.value === 'all'
                      ? requests.length
                      : item.value === 'needs'
                        ? requests.filter(isNeedsAction).length
                        : requests.filter((request) => request.type === item.value).length
                  return (
                    <button
                      key={item.value}
                      type="button"
                      role="tab"
                      aria-selected={requestFilter === item.value}
                      data-pill-active={
                        requestFilter === item.value ? 'true' : 'false'
                      }
                      className={`filter-chip${requestFilter === item.value ? ' active' : ''}`}
                      onClick={() => setRequestFilter(item.value)}
                    >
                      {item.label} <span>{count}</span>
                    </button>
                  )
                })}
              </div>

              {visibleRequests.length === 0 ? (
                <EmptyState icon={<IconChat size={26} />} title="Nothing here right now.">
                  <p>Try another filter to see your other requests.</p>
                </EmptyState>
              ) : (
                <div className="request-list">
                  {visibleRequests.map((request, index) => {
                    const pendingConfirm =
                      confirmAction?.requestId === request.id
                        ? confirmAction.action
                        : null
                    const actions = requestActions(request)
                    return (
                      <article
                        className="request-card agent-request"
                        key={request.id}
                        style={{
                          animationDelay: `${Math.min(index, 8) * 55}ms`,
                        }}
                      >
                        <div className="request-card-head">
                          <div className="request-badges">
                            <TypePill type={request.type} />
                            <StatusBadge status={request.status} />
                            {isNeedsAction(request) && (
                              <span className="needs-dot">Needs action</span>
                            )}
                          </div>
                          <span className="request-date">
                            Received {formatDate(request.createdAt)}
                          </span>
                        </div>

                        <div className="request-card-body stacked">
                          <div className="student-strip">
                            <span className="avatar">{initials(request.studentName)}</span>
                            <div className="student-strip-text">
                              <strong>{request.studentName}</strong>
                              <span>
                                {request.studentPhone}
                                {request.studentEmail ? ` · ${request.studentEmail}` : ''}
                              </span>
                            </div>
                            <div className="student-contact-links">
                              <a
                                className="btn btn-small btn-outline"
                                href={`tel:${request.studentPhone.replace(/[^\d+]/g, '')}`}
                              >
                                <IconPhone size={14} /> Call
                              </a>
                              {request.studentEmail && (
                                <a
                                  className="btn btn-small btn-outline"
                                  href={`mailto:${request.studentEmail}`}
                                >
                                  <IconMail size={14} /> Email
                                </a>
                              )}
                            </div>
                          </div>

                          <div className="request-info">
                            <p className="request-for">
                              {request.type === 'booking'
                                ? 'Booking request for'
                                : request.type === 'viewing'
                                  ? 'Viewing request for'
                                  : 'Enquiry about'}{' '}
                              <strong>                              {request.listingTitle}</strong> ·{' '}
                              {request.listingArea} · {money(request.listingPriceUsd)} /
                              month · Deposit {money(request.listingDepositUsd)} · Agent fee{' '}
                              {money(request.listingAgentFeeUsd)}
                              {!request.listingExists ? ' · Listing no longer available' : ''}
                            </p>

                            {request.type === 'viewing' &&
                              request.viewingDate &&
                              request.viewingTime && (
                                <div className="viewing-callout">
                                  <span className="callout-icon">
                                    <IconHome size={18} />
                                  </span>
                                  <div>
                                    <strong>
                                      {formatViewing(
                                        request.viewingDate,
                                        request.viewingTime,
                                      )}
                                    </strong>
                                    <span>Requested viewing slot</span>
                                  </div>
                                </div>
                              )}

                            {request.message && (
                              <p className="request-message">“{request.message}”</p>
                            )}

                            {request.type === 'booking' && (
                              <div className="agent-payment-note">
                                <IconWallet size={19} />
                                <p>
                                  {request.status === 'confirmed'
                                    ? `Confirmed. Collect ${money(request.listingPriceUsd)} / month + ${money(request.listingDepositUsd)} deposit + ${money(request.listingAgentFeeUsd)} agent fee from the student directly.`
                                    : `If you confirm, the student pays you ${money(request.listingPriceUsd)} / month + ${money(request.listingDepositUsd)} deposit + ${money(request.listingAgentFeeUsd)} agent fee directly. CampusKey does not collect payments.`}
                                </p>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="request-card-foot">
                          <span className="request-ref">
                            Ref {request.id.slice(0, 8).toUpperCase()}
                          </span>
                          {actions && <div className="request-actions">{actions}</div>}
                        </div>

                        {pendingConfirm && (
                          <div className="confirm-box inline" role="group" aria-label="Confirm request action">
                            <span>{confirmText(request, pendingConfirm)}</span>
                            <div className="confirm-actions">
                              <button
                                type="button"
                                className="btn btn-small btn-quiet"
                                onClick={() => setConfirmAction(null)}
                                disabled={busyRequestId === request.id}
                              >
                                Keep it
                              </button>
                              <button
                                type="button"
                                className="btn btn-small btn-danger"
                                onClick={() => void act(request, pendingConfirm)}
                                disabled={busyRequestId === request.id}
                              >
                                {busyRequestId === request.id
                                  ? 'Working…'
                                  : pendingConfirm === 'decline'
                                    ? 'Yes, decline'
                                    : 'Yes, cancel'}
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    )
                  })}
                </div>
              )}
            </>
          )}
        </section>
      ) : (
        <section aria-label="Agency settings" className="settings-grid">
          <div className="settings-card">
            <span className="eyebrow">Agency settings</span>
            <h2>How students see you</h2>
            <p className="muted">
              These details appear on every listing and on booking requests.
            </p>
            <ProfileForm
              role="agent"
              initial={profile}
              submitLabel="Save agency details"
              onSubmit={saveSettings}
            />
          </div>
          <aside className="settings-aside">
            <span className="aside-icon">
              <IconWallet size={24} />
            </span>
            <h3>You collect payment directly.</h3>
            <p>
              CampusKey does not take rent, deposits or booking fees. When you
              confirm a booking, the student sees your payment details in their
              account.
            </p>
            <ul>
              <li>Give clear steps for mobile money, bank or cash.</li>
              <li>Ask the student to send proof of payment to you.</li>
              <li>Always give a receipt and keep your own record.</li>
            </ul>
          </aside>
        </section>
      )}

      {editingListing !== null && (
        <ListingFormModal
          listing={editingListing === 'new' ? null : editingListing}
          onClose={() => setEditingListing(null)}
          onSaved={async (message) => {
            setEditingListing(null)
            toast(message, 'success')
            await load(true)
          }}
        />
      )}
    </div>
  )
}

/* ------------------------------------------------------- listing form modal */

function ListingFormModal({
  listing,
  onClose,
  onSaved,
}: {
  listing: Listing | null
  onClose: () => void
  onSaved: (message: string) => Promise<void>
}) {
  const prefix = useId()
  const [title, setTitle] = useState(listing?.title ?? '')
  const [description, setDescription] = useState(listing?.description ?? '')
  const [area, setArea] = useState(listing?.area ?? '')
  const [address, setAddress] = useState(listing?.address ?? '')
  const [distanceKm, setDistanceKm] = useState(
    listing ? String(listing.distanceKm) : '',
  )
  const [roomType, setRoomType] = useState<RoomType>(listing?.roomType ?? 'Single room')
  const [priceUsd, setPriceUsd] = useState(listing ? String(listing.priceUsd) : '')
  const [depositUsd, setDepositUsd] = useState(
    listing ? String(listing.depositUsd) : '',
  )
  const [agentFeeUsd, setAgentFeeUsd] = useState(
    listing ? String(listing.agentFeeUsd) : '',
  )
  const [roomsAvailable, setRoomsAvailable] = useState(
    listing ? String(listing.roomsAvailable) : '1',
  )
  const [amenities, setAmenities] = useState<string[]>(listing?.amenities ?? [])
  const [file, setFile] = useState<File | null>(null)
  const [attachmentKeys, setAttachmentKeys] = useState<string[]>(listing?.attachmentKeys ?? [])
  const [attachmentFiles, setAttachmentFiles] = useState<File[]>([])
  const [preview, setPreview] = useState<string | null>(listing?.imageUrl ?? null)
  const [removeExisting, setRemoveExisting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const datalistId = `${prefix}-areas`
  const photoInputId = `${prefix}-photo`

  function toggleAmenity(item: string) {
    setAmenities((previous) =>
      previous.includes(item)
        ? previous.filter((value) => value !== item)
        : [...previous, item],
    )
  }

  function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    event.target.value = ''
    if (!chosen) return
    const alreadyHasCover = Boolean(file || (listing?.imageKey && !removeExisting))
    if (!alreadyHasCover && attachmentKeys.length + attachmentFiles.length >= 5) {
      setError('Remove an additional photo first to make room for a cover photo.')
      return
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(chosen.type)) {
      setError('Upload a JPG, PNG or WebP photo.')
      return
    }
    if (chosen.size > 3 * 1024 * 1024) {
      setError('Photo must be 3 MB or smaller.')
      return
    }
    setError('')
    setFile(chosen)
    setRemoveExisting(false)
    setPreview(URL.createObjectURL(chosen))
  }

  function clearPhoto() {
    setFile(null)
    setPreview(null)
    setRemoveExisting(true)
    setError('')
  }

  function chooseAttachments(event: ChangeEvent<HTMLInputElement>) {
    const chosen = [...(event.target.files ?? [])]
    event.target.value = ''
    const coverCount = file || (listing?.imageKey && !removeExisting) ? 1 : 0
    if (attachmentKeys.length + attachmentFiles.length + chosen.length + coverCount > 5) {
      setError('A property can have up to five photos, including its cover photo.')
      return
    }
    if (chosen.some((item) => !['image/jpeg', 'image/png', 'image/webp'].includes(item.type) || item.size > 3 * 1024 * 1024)) {
      setError('Each photo must be JPG, PNG or WebP and 3 MB or smaller.')
      return
    }
    setError('')
    setAttachmentFiles((previous) => [...previous, ...chosen])
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      let imageKey: string | null | undefined
      if (file) {
        const uploaded = await api<{ key: string }>('/api/agent/images', {
          method: 'POST',
          headers: { 'Content-Type': file.type },
          body: file,
        })
        imageKey = uploaded.key
      } else if (removeExisting) {
        imageKey = null
      }
      const uploadedAttachmentKeys: string[] = []
      for (const attachment of attachmentFiles) {
        const uploaded = await api<{ key: string }>('/api/agent/images', {
          method: 'POST', headers: { 'Content-Type': attachment.type }, body: attachment,
        })
        uploadedAttachmentKeys.push(uploaded.key)
      }
      const payload: Record<string, unknown> = {
        title: title.trim(),
        description: description.trim(),
        area: area.trim(),
        address: address.trim(),
        distanceKm: Number(distanceKm),
        roomType,
        priceUsd: Number(priceUsd),
        depositUsd: Number(depositUsd),
        agentFeeUsd: Number(agentFeeUsd),
        roomsAvailable: Number(roomsAvailable),
        amenities,
        attachmentKeys: [...attachmentKeys, ...uploadedAttachmentKeys],
      }
      if (imageKey !== undefined) payload.imageKey = imageKey
      await api(
        listing ? `/api/agent/listings/${listing.id}` : '/api/agent/listings',
        {
          method: listing ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        },
      )
      await onSaved(listing ? 'Home updated.' : 'Home published. Students can now find it.')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={listing ? 'Edit home' : 'Add a home'}
      eyebrow={listing ? listing.title : 'New listing'}
      onClose={onClose}
      size="lg"
      preventClose={busy}
    >
      <form className="listing-form" onSubmit={submit}>
        <div className="field">
          <label htmlFor={`${prefix}-title`}>Listing title</label>
          <input
            id={`${prefix}-title`}
            type="text"
            required
            minLength={5}
            maxLength={100}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Sunlit single room in Ascot"
            disabled={busy}
          />
        </div>

        <div className="form-row two">
          <div className="field">
            <label htmlFor={`${prefix}-area`}>Area / suburb</label>
            <input
              id={`${prefix}-area`}
              type="text"
              required
              minLength={2}
              maxLength={60}
              list={datalistId}
              value={area}
              onChange={(event) => setArea(event.target.value)}
              placeholder="e.g. Ascot"
              disabled={busy}
            />
            <datalist id={datalistId}>
              {AREA_SUGGESTIONS.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </div>
          <div className="field">
            <label htmlFor={`${prefix}-address`}>Street address or landmark</label>
            <input
              id={`${prefix}-address`}
              type="text"
              required
              minLength={3}
              maxLength={160}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="e.g. 12 Fife Street, Ascot"
              disabled={busy}
            />
          </div>
        </div>

        <div className="form-row three">
          <div className="field">
            <label htmlFor={`${prefix}-distance`}>Distance to NUST (km)</label>
            <input
              id={`${prefix}-distance`}
              type="number"
              required
              min={0.1}
              max={50}
              step={0.1}
              inputMode="decimal"
              value={distanceKm}
              onChange={(event) => setDistanceKm(event.target.value)}
              placeholder="e.g. 1.2"
              disabled={busy}
            />
          </div>
          <div className="field">
            <label htmlFor={`${prefix}-type`}>Room type</label>
            <SelectMenu
              id={`${prefix}-type`}
              value={roomType}
              options={ROOM_TYPES.map((item) => ({
                value: item,
                label: item,
              }))}
              onChange={(value) => setRoomType(value as RoomType)}
              disabled={busy}
            />
          </div>
          <div className="field">
            <label htmlFor={`${prefix}-spots`}>Spots available</label>
            <input
              id={`${prefix}-spots`}
              type="number"
              required
              min={0}
              max={100}
              step={1}
              inputMode="numeric"
              value={roomsAvailable}
              onChange={(event) => setRoomsAvailable(event.target.value)}
              disabled={busy}
            />
            <span className="field-hint">Set to 0 to pause this listing.</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor={`${prefix}-price`}>Monthly rent (USD)</label>
          <div className="money-input">
            <span>$</span>
            <input
              id={`${prefix}-price`}
              type="number"
              required
              min={20}
              max={5000}
              step={1}
              inputMode="numeric"
              value={priceUsd}
              onChange={(event) => setPriceUsd(event.target.value)}
              placeholder="e.g. 180"
              disabled={busy}
            />
            <em>per month</em>
          </div>
        </div>

        <div className="form-row two">
          <div className="field">
            <label htmlFor={`${prefix}-deposit`}>Deposit (USD)</label>
            <div className="money-input">
              <span>$</span>
              <input
                id={`${prefix}-deposit`}
                type="number"
                required
                min={0}
                max={20000}
                step={1}
                inputMode="numeric"
                value={depositUsd}
                onChange={(event) => setDepositUsd(event.target.value)}
                placeholder="e.g. 180"
                disabled={busy}
              />
              <em>one-off</em>
            </div>
            <span className="field-hint">
              Paid directly to the agent. Enter 0 if there is no deposit.
            </span>
          </div>
          <div className="field">
            <label htmlFor={`${prefix}-agent-fee`}>Agent fee (USD)</label>
            <div className="money-input">
              <span>$</span>
              <input
                id={`${prefix}-agent-fee`}
                type="number"
                required
                min={0}
                max={5000}
                step={1}
                inputMode="numeric"
                value={agentFeeUsd}
                onChange={(event) => setAgentFeeUsd(event.target.value)}
                placeholder="e.g. 90"
                disabled={busy}
              />
              <em>one-off</em>
            </div>
            <span className="field-hint">
              Paid directly to the agent. Enter 0 if there is no fee.
            </span>
          </div>
        </div>

        <div className="field">
          <label htmlFor={`${prefix}-description`}>Description</label>
          <textarea
            id={`${prefix}-description`}
            required
            minLength={20}
            maxLength={2500}
            rows={5}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Describe the room, what is included, who shares the house, and what makes it good for a student."
            disabled={busy}
          />
          <span className="field-hint">{description.length}/2500 characters</span>
        </div>

        <fieldset className="field amenities-field">
          <legend>What is included?</legend>
          <div className="amenity-options">
            {AMENITY_OPTIONS.map((item) => (
              <label
                key={item}
                className={`amenity-pill${amenities.includes(item) ? ' selected' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={amenities.includes(item)}
                  onChange={() => toggleAmenity(item)}
                  disabled={busy}
                />
                <span>{item}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="field photo-field">
          <span className="field-label">Cover photo</span>
          <div className="photo-upload">
            <div className="photo-preview">
              {preview ? (
                <img src={preview} alt="Listing preview" />
              ) : (
                <div className="photo-empty">
                  <IconBed size={30} />
                  <span>Add a clear photo of the room</span>
                </div>
              )}
            </div>
            <div className="photo-controls">
              <input
                id={photoInputId}
                className="visually-hidden"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={choosePhoto}
                disabled={busy}
              />
              <label htmlFor={photoInputId} className="btn btn-small btn-outline">
                {preview ? 'Change photo' : 'Choose photo'}
              </label>
              {preview && (
                <button
                  type="button"
                  className="btn btn-small btn-quiet danger-text"
                  onClick={clearPhoto}
                  disabled={busy}
                >
                  Remove photo
                </button>
              )}
              <span className="field-hint">
                JPG, PNG or WebP, up to 3 MB. One clear photo helps students
                choose your home.
              </span>
            </div>
          </div>
        </div>

        <div className="field photo-field">
          <label htmlFor={`${prefix}-attachments`}>Additional property photos</label>
          <input id={`${prefix}-attachments`} type="file" multiple accept="image/jpeg,image/png,image/webp"
            onChange={chooseAttachments} disabled={busy || attachmentKeys.length + attachmentFiles.length >= 5} />
          <span className="field-hint">Up to five photos total, including the cover. JPG, PNG or WebP, up to 3 MB each.</span>
          {(attachmentKeys.length > 0 || attachmentFiles.length > 0) && <div className="attachment-list">
            {attachmentKeys.map((key) => <span key={key}>{key.split('/').pop()}
              <button type="button" aria-label="Remove photo" onClick={() => setAttachmentKeys((items) => items.filter((item) => item !== key))}>×</button></span>)}
            {attachmentFiles.map((item, index) => <span key={`${item.name}-${index}`}>{item.name}
              <button type="button" aria-label="Remove selected photo" onClick={() => setAttachmentFiles((items) => items.filter((_, i) => i !== index))}>×</button></span>)}
          </div>}
          {listing?.attachmentKeys.map((key) => attachmentKeys.includes(key) && imageUrlFor(key) ? <img key={`${key}-preview`} className="attachment-thumb" src={imageUrlFor(key) ?? undefined} alt="Property photo" /> : null)}
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="form-actions">
          <button
            type="button"
            className="btn btn-quiet"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : listing ? 'Save changes' : 'Publish home'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
