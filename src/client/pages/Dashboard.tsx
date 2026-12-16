import { useEffect, useState } from 'react'
import type {
  AccommodationRequest,
  Profile,
  RequestType,
} from '../../shared/types'
import {
  api,
  errorMessage,
  formatDate,
  formatViewing,
  initials,
  money,
} from '../api'
import {
  EmptyState,
  Modal,
  usePillGlide,
  PageLoader,
  ProfileForm,
  StatusBadge,
  TypePill,
  type ProfileValues,
} from '../components'
import { useApp } from '../context'
import {
  IconBed,
  IconCalendar,
  IconEdit,
  IconHome,
  IconPhone,
  IconUser,
  IconWallet,
} from '../icons'

type RequestFilter = 'all' | RequestType

const FILTERS: { value: RequestFilter; label: string }[] = [
  { value: 'all', label: 'All requests' },
  { value: 'booking', label: 'Bookings' },
  { value: 'viewing', label: 'Viewings' },
  { value: 'enquiry', label: 'Enquiries' },
]

export function Dashboard({ profile }: { profile: Profile }) {
  const { navigate, refreshSession, toast } = useApp()
  const [requests, setRequests] = useState<AccommodationRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [filter, setFilter] = useState<RequestFilter>('all')
  const [cancelTarget, setCancelTarget] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const filterGlide = usePillGlide(filter, FILTERS.length)

  useEffect(() => {
    let live = true
    setLoading(true)
    setError('')
    api<{ requests: AccommodationRequest[] }>('/api/requests')
      .then((result) => {
        if (live) setRequests(result.requests)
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
  }, [reload])

  async function cancelRequest(request: AccommodationRequest) {
    if (busyId) return
    setBusyId(request.id)
    try {
      const result = await api<{ request: AccommodationRequest }>(
        `/api/requests/${request.id}`,
        { method: 'PATCH', body: JSON.stringify({ action: 'cancel' }) },
      )
      setRequests((previous) =>
        previous.map((item) =>
          item.id === result.request.id ? result.request : item,
        ),
      )
      setCancelTarget(null)
      toast(
        request.type === 'booking' && request.status === 'confirmed'
          ? 'Booking cancelled. The spot is back with the agent.'
          : request.type === 'viewing'
            ? 'Viewing request cancelled.'
            : 'Request cancelled.',
        'success',
      )
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  async function saveProfile(values: ProfileValues) {
    await api('/api/profile', {
      method: 'PUT',
      body: JSON.stringify({
        fullName: values.fullName,
        phone: values.phone,
        dateOfBirth: values.dateOfBirth ?? '',
        marketingOptIn: values.marketingOptIn ?? false,
      }),
    })
    await refreshSession()
    setEditing(false)
    toast('Your details are saved.', 'success')
  }

  const visible =
    filter === 'all'
      ? requests
      : requests.filter((request) => request.type === filter)
  const activeCount = requests.filter((request) =>
    ['pending', 'confirmed'].includes(request.status),
  ).length
  const confirmedCount = requests.filter(
    (request) => request.status === 'confirmed',
  ).length

  return (
    <div className="dashboard-page container">
      <div className="dashboard-head">
        <div>
          <span className="eyebrow">My requests</span>
          <h1>Hi {profile.fullName.split(' ')[0]}, here is your home search.</h1>
          <p className="dashboard-lead">
            Track your enquiries, bookings and viewings in one place. When an
            agent confirms a booking, pay them directly using the details on
            your request.
          </p>
        </div>
        <div className="profile-chip">
          <span className="avatar">{initials(profile.fullName)}</span>
          <div>
            <span className="tiny-label">Student account</span>
            <strong>{profile.fullName}</strong>
            <span>{profile.phone}</span>
          </div>
          <button
            type="button"
            className="icon-btn bordered"
            aria-label="Edit your details"
            title="Edit your details"
            onClick={() => setEditing(true)}
          >
            <IconEdit size={17} />
          </button>
        </div>
      </div>

      <div className="mini-stats">
        <div className="mini-stat">
          <span>Active requests</span>
          <strong>{activeCount}</strong>
          <small>Waiting on an agent or ready</small>
        </div>
        <div className="mini-stat">
          <span>Confirmed</span>
          <strong>{confirmedCount}</strong>
          <small>Bookings and viewings confirmed</small>
        </div>
        <div className="mini-stat">
          <span>Total sent</span>
          <strong>{requests.length}</strong>
          <small>Enquiries, bookings and viewings</small>
        </div>
      </div>

      <div
        className="filter-row pill-glide-group"
        role="tablist"
        aria-label="Filter requests"
        ref={filterGlide.ref}
        data-pill-ready={filterGlide.ready ? 'true' : 'false'}
      >
        <span className="pill-glide" style={filterGlide.style} aria-hidden="true" />
        {FILTERS.map((item) => {
          const count =
            item.value === 'all'
              ? requests.length
              : requests.filter((request) => request.type === item.value).length
          return (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={filter === item.value}
              data-pill-active={filter === item.value ? 'true' : 'false'}
              className={`filter-chip${filter === item.value ? ' active' : ''}`}
              onClick={() => setFilter(item.value)}
            >
              {item.label} <span>{count}</span>
            </button>
          )
        })}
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
        <PageLoader label="Loading your requests…" />
      ) : visible.length === 0 ? (
        <EmptyState icon={<IconHome size={28} />} title={requests.length ? 'Nothing in this tab yet.' : 'No requests yet.'}>
          <p>
            {requests.length
              ? 'Try another tab to see your other requests.'
              : 'Find a home you like, then send an enquiry, book a viewing or request a spot.'}
          </p>
          {!requests.length && (
            <button
              type="button"
              className="btn btn-primary btn-small"
              onClick={() => navigate('/')}
            >
              Find a home
            </button>
          )}
        </EmptyState>
      ) : (
        <div className="request-list">
          {visible.map((request, index) => (
            <article
              className="request-card"
              key={request.id}
              style={{ animationDelay: `${Math.min(index, 8) * 55}ms` }}
            >
              <div className="request-card-head">
                <div className="request-badges">
                  <TypePill type={request.type} />
                  <StatusBadge status={request.status} />
                </div>
                <span className="request-date">Sent {formatDate(request.createdAt)}</span>
              </div>

              <div className="request-card-body">
                <div className="request-thumb">
                  {request.listingImageUrl ? (
                    <img src={request.listingImageUrl} alt="" />
                  ) : (
                    <span>
                      <IconBed size={24} />
                    </span>
                  )}
                </div>
                <div className="request-info">
                  <h3>
                    {request.listingExists ? (
                      <button
                        type="button"
                        className="title-link"
                        onClick={() => navigate(`/listings/${request.listingId}`)}
                      >
                        {request.listingTitle}
                      </button>
                    ) : (
                      request.listingTitle
                    )}
                  </h3>
                  <p className="request-sub">
                    {request.listingArea} · {money(request.listingPriceUsd)} / month ·
                    Deposit {money(request.listingDepositUsd)} · Agent fee{' '}
                    {money(request.listingAgentFeeUsd)}
                    {!request.listingExists ? ' · Listing no longer available' : ''}
                  </p>

                  {request.type === 'viewing' &&
                    request.viewingDate &&
                    request.viewingTime && (
                      <div className="viewing-callout">
                        <IconCalendar size={19} />
                        <div>
                          <strong>
                            {formatViewing(request.viewingDate, request.viewingTime)}
                          </strong>
                          <span>Requested viewing time</span>
                        </div>
                      </div>
                    )}

                  {request.message && (
                    <p className="request-message">“{request.message}”</p>
                  )}

                  <div className="agent-line">
                    <span className="mini-avatar">{initials(request.agent.agencyName)}</span>
                    <span>
                      <strong>{request.agent.agencyName}</strong> ·{' '}
                      {request.agent.contactName}
                    </span>
                    <a
                      className="tel-link"
                      href={`tel:${request.agent.phone.replace(/[^\d+]/g, '')}`}
                    >
                      <IconPhone size={14} /> {request.agent.phone}
                    </a>
                  </div>

                  {request.type === 'booking' &&
                    request.status === 'pending' && (
                      <div className="payment-panel pending">
                        <div className="payment-head">
                          <IconWallet size={21} />
                          <div>
                            <strong>Wait for the agent to confirm</strong>
                            <span>
                              {request.agent.agencyName} will confirm your spot
                              first. Do not pay yet. Their payment details will
                              appear here after they confirm.
                            </span>
                          </div>
                        </div>
                      </div>
                    )}

                  {request.type === 'booking' &&
                    request.status === 'confirmed' && (
                      <div className="payment-panel confirmed">
                        <div className="payment-head">
                          <IconWallet size={21} />
                          <div>
                            <strong>
                              Spot confirmed — pay {request.agent.agencyName}{' '}
                              directly
                            </strong>
                            <span>
                              {money(request.listingPriceUsd)} / month +{' '}
                              {money(request.listingDepositUsd)} deposit +{' '}
                              {money(request.listingAgentFeeUsd)} agent fee ·
                              CampusKey does not handle this payment.
                            </span>
                          </div>
                        </div>
                        {request.agent.paymentDetails ? (
                          <pre className="payment-details">
                            {request.agent.paymentDetails}
                          </pre>
                        ) : (
                          <p className="payment-details">
                            Call the agent on {request.agent.phone} for payment
                            details.
                          </p>
                        )}
                        <p className="payment-foot">
                          Pay the agent directly and ask for a receipt.
                        </p>
                      </div>
                    )}
                </div>
              </div>

              <div className="request-card-foot">
                <span className="request-ref">
                  Ref {request.id.slice(0, 8).toUpperCase()}
                </span>
                {cancelTarget === request.id ? (
                  <div className="confirm-inline" role="group" aria-label="Confirm cancellation">
                    <span>
                      {request.type === 'booking'
                        ? request.status === 'confirmed'
                          ? 'Cancel this booking? Your spot goes back to the agent.'
                          : 'Cancel this booking request?'
                        : 'Cancel this viewing request?'}
                    </span>
                    <button
                      type="button"
                      className="btn btn-quiet btn-small"
                      onClick={() => setCancelTarget(null)}
                      disabled={busyId === request.id}
                    >
                      Keep it
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-small"
                      onClick={() => void cancelRequest(request)}
                      disabled={busyId === request.id}
                    >
                      {busyId === request.id ? 'Cancelling…' : 'Yes, cancel'}
                    </button>
                  </div>
                ) : (
                  request.type !== 'enquiry' &&
                  ['pending', 'confirmed'].includes(request.status) && (
                    <button
                      type="button"
                      className="btn btn-quiet btn-small danger-text"
                      onClick={() => setCancelTarget(request.id)}
                    >
                      Cancel {request.type}
                    </button>
                  )
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {editing && (
        <Modal
          title="Your details"
          eyebrow="Student account"
          onClose={() => setEditing(false)}
          size="sm"
        >
          <p className="modal-intro">
            Agents you contact see your name and phone number.
          </p>
          <ProfileForm
            role="student"
            initial={profile}
            submitLabel="Save details"
            onSubmit={saveProfile}
            onCancel={() => setEditing(false)}
          />
        </Modal>
      )}

      <div className="dashboard-tip">
        <IconUser size={18} />
        <p>
          <strong>Paying safely:</strong> only pay an agent after they confirm
          your booking. CampusKey never asks for rent, a deposit or an agent fee
          on this site.
        </p>
      </div>
    </div>
  )
}
