import { useEffect, useState, type FormEvent } from 'react'
import type { AccommodationRequest, Listing } from '../../shared/types'
import { imageUrlFor } from '../../shared/images'
import {
  api,
  errorMessage,
  formatViewing,
  initials,
  localDatePlus,
  localToday,
  money,
  spotsLabel,
  VIEWING_TIMES,
} from '../api'
import {
  Modal,
  PageLoader,
  SelectMenu,
  StatusBadge,
  WheelDatePicker,
} from '../components'
import { useApp } from '../context'
import {
  IconArrow,
  IconBed,
  IconCalendar,
  IconChat,
  IconCheck,
  IconClock,
  IconPin,
  IconShield,
  IconUser,
  IconWallet,
} from '../icons'

type RequestMode = 'booking' | 'viewing' | 'enquiry'

const MODE_COPY: Record<
  RequestMode,
  { title: string; submit: string; noteLabel: string; notePlaceholder: string }
> = {
  booking: {
    title: 'Book a spot',
    submit: 'Send booking request',
    noteLabel: 'Message to the agent (optional)',
    notePlaceholder: 'e.g. When you would like to move in, or any questions about the room.',
  },
  viewing: {
    title: 'Book a viewing',
    submit: 'Request viewing',
    noteLabel: 'Anything the agent should know? (optional)',
    notePlaceholder: 'e.g. I can come after my morning lecture.',
  },
  enquiry: {
    title: 'Send an enquiry',
    submit: 'Send enquiry',
    noteLabel: 'Your question',
    notePlaceholder: 'Ask about the room, the rent, what is included, or move-in dates.',
  },
}

export function ListingDetail({ id }: { id: string }) {
  const { navigate } = useApp()
  const [listing, setListing] = useState<Listing | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [modalMode, setModalMode] = useState<RequestMode | null>(null)
  const [imageFailed, setImageFailed] = useState(false)

  useEffect(() => {
    let live = true
    setLoading(true)
    setError('')
    setImageFailed(false)
    api<{ listing: Listing }>(`/api/listings/${encodeURIComponent(id)}`)
      .then((result) => {
        if (live) setListing(result.listing)
      })
      .catch((err) => {
        if (live) {
          setListing(null)
          setError(errorMessage(err))
        }
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [id, reload])

  if (loading) {
    return (
      <div className="container page-pad">
        <PageLoader label="Opening this home…" />
      </div>
    )
  }

  if (error || !listing) {
    return (
      <div className="container page-pad narrow">
        <div className="error-panel" role="alert">
          <h2>We could not open this home.</h2>
          <p>{error || 'Listing not found.'}</p>
          <div className="inline-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setReload((value) => value + 1)}
            >
              Try again
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => navigate('/')}
            >
              Back to all homes
            </button>
          </div>
        </div>
      </div>
    )
  }

  const full = listing.roomsAvailable < 1
  const showImage = Boolean(listing.imageUrl) && !imageFailed

  return (
    <div className="detail-page">
      <div className="container">
        <button type="button" className="back-link" onClick={() => navigate('/')}>
          <IconArrow size={16} className="flip-x" /> Back to all homes
        </button>

        <div className="detail-grid">
          <div className="detail-main">
            <div className="detail-hero">
              {showImage ? (
                <img
                  src={listing.imageUrl ?? undefined}
                  alt={`${listing.title} in ${listing.area}`}
                  onError={() => setImageFailed(true)}
                />
              ) : (
                <div className="image-placeholder large">
                  <IconBed size={46} />
                  <span>No photo for this home yet</span>
                </div>
              )}
              <span className={`spot-badge${full ? ' full' : ''}`}>
                {spotsLabel(listing.roomsAvailable)}
              </span>
            </div>
            {listing.attachmentKeys.length > 0 && <div className="detail-gallery" aria-label="More property photos">
              {listing.attachmentKeys.map((key, index) => <img key={key} src={imageUrlFor(key) ?? undefined} alt={`${listing.title}, photo ${index + 2}`} loading="lazy" />)}
            </div>}

            <div className="detail-title-block">
              <div className="detail-meta">
                <span>
                  <IconPin size={15} /> {listing.area}
                </span>
                <span>
                  <IconArrow size={15} /> {Number(listing.distanceKm.toFixed(1))} km to NUST
                </span>
              </div>
              <h1>{listing.title}</h1>
              <p className="detail-address">{listing.address}</p>
            </div>

            <section className="detail-section">
              <h2>About this home</h2>
              <p className="detail-description">{listing.description}</p>
            </section>

            <section className="detail-section">
              <h2>What this home offers</h2>
              {listing.amenities.length > 0 ? (
                <ul className="amenities-grid">
                  {listing.amenities.map((amenity) => (
                    <li key={amenity}>
                      <span className="amenity-check">
                        <IconCheck size={14} />
                      </span>
                      {amenity}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">
                  The agent has not listed extra amenities yet. Ask them in an
                  enquiry.
                </p>
              )}
            </section>

            <section className="detail-location">
              <div>
                <span className="eyebrow">Location</span>
                <h2>{listing.area}</h2>
                <p>
                  <IconPin size={17} /> {listing.address}
                </p>
              </div>
              <div className="distance-tile">
                <strong>{Number(listing.distanceKm.toFixed(1))} km</strong>
                <span>to NUST</span>
              </div>
            </section>
          </div>

          <aside className="detail-aside">
            <div className="booking-card">
              <div className="booking-top">
                <div className="booking-price">
                  <strong>{money(listing.priceUsd)}</strong>
                  <span>/ month</span>
                </div>
                <span className={`spot-badge inline${full ? ' full' : ''}`}>
                  {spotsLabel(listing.roomsAvailable)}
                </span>
              </div>
              <p className="booking-room">
                <IconBed size={16} /> {listing.roomType}
              </p>

              <dl className="cost-breakdown">
                <div>
                  <dt>Monthly rent</dt>
                  <dd>{money(listing.priceUsd)}</dd>
                </div>
                <div>
                  <dt>Deposit</dt>
                  <dd>{money(listing.depositUsd)}</dd>
                </div>
                <div>
                  <dt>Agent fee</dt>
                  <dd>{money(listing.agentFeeUsd)}</dd>
                </div>
                <div className="cost-total">
                  <dt>Move-in total</dt>
                  <dd>
                    {money(
                      listing.priceUsd + listing.depositUsd + listing.agentFeeUsd,
                    )}
                  </dd>
                </div>
              </dl>
              <p className="cost-note">
                Paid directly to {listing.agent.agencyName}. CampusKey takes no
                payment.
              </p>

              <div className="booking-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  disabled={full}
                  onClick={() => setModalMode('booking')}
                >
                  {full ? 'Fully booked' : 'Book a spot'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-block"
                  onClick={() => setModalMode('viewing')}
                >
                  <IconCalendar size={17} /> Book a viewing
                </button>
                <button
                  type="button"
                  className="btn btn-quiet btn-block"
                  onClick={() => setModalMode('enquiry')}
                >
                  <IconChat size={17} /> Send an enquiry
                </button>
              </div>

              <div className="agent-box">
                <span className="avatar">{initials(listing.agent.agencyName)}</span>
                <div className="agent-box-text">
                  <span className="tiny-label">Listed by</span>
                  <strong>{listing.agent.agencyName}</strong>
                  <span>{listing.agent.contactName}</span>
                  <a
                    href={`tel:${listing.agent.phone.replace(/[^\d+]/g, '')}`}
                    className="agent-phone"
                  >
                    {listing.agent.phone}
                  </a>
                </div>
              </div>

              <div className="pay-mini">
                <IconShield size={20} />
                <p>
                  <strong>Pay the agent directly.</strong> CampusKey never asks
                  you to pay on this site.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {modalMode && (
        <RequestModal
          listing={listing}
          mode={modalMode}
          onClose={() => setModalMode(null)}
        />
      )}
    </div>
  )
}

function RequestModal({
  listing,
  mode,
  onClose,
}: {
  listing: Listing
  mode: RequestMode
  onClose: () => void
}) {
  const { session, profile, navigate } = useApp()
  const [note, setNote] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('10:00')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState<AccommodationRequest | null>(null)
  const copy = MODE_COPY[mode]
  const user = session?.user

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError('')
    if (mode === 'viewing' && !date) {
      setError('Choose a day for your viewing.')
      return
    }
    if (mode === 'enquiry' && note.trim().length < 5) {
      setError('Write a question of at least 5 characters.')
      return
    }
    setBusy(true)
    try {
      const payload: Record<string, string> = {
        type: mode,
        listingId: listing.id,
      }
      if (note.trim()) payload.message = note.trim()
      if (mode === 'viewing') {
        payload.viewingDate = date
        payload.viewingTime = time
      }
      const result = await api<{ request: AccommodationRequest }>(
        '/api/requests',
        { method: 'POST', body: JSON.stringify(payload) },
      )
      setSent(result.request)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  let content

  if (sent) {
    const heading =
      mode === 'booking'
        ? 'Booking request sent'
        : mode === 'viewing'
          ? 'Viewing request sent'
          : 'Enquiry sent'
    const message =
      mode === 'booking'
        ? `The agent will confirm your spot and contact you. Pay ${listing.agent.agencyName} directly only after the agent confirms your booking.`
        : mode === 'viewing'
          ? `The agent will confirm your viewing for ${formatViewing(
              sent.viewingDate ?? date,
              sent.viewingTime ?? time,
            )}. You can check the status in My requests.`
          : 'The agent will get back to you with an answer. You can check the status in My requests.'
    content = (
      <div className="modal-state success-state">
        <div className="state-icon success">
          <IconCheck size={30} />
        </div>
        <h3>{heading}</h3>
        <p>{message}</p>
        <div className="state-request">
          <StatusBadge status={sent.status} />
          <span>{sent.listingTitle}</span>
        </div>
        <div className="modal-state-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onClose()
              navigate('/dashboard')
            }}
          >
            View my requests
          </button>
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    )
  } else if (!user) {
    content = (
      <div className="modal-state">
        <div className="state-icon">
          <IconUser size={26} />
        </div>
        <h3>Sign in to continue</h3>
        <p>
          Sign in to send an enquiry, request a viewing or book a spot. It only
          takes a moment.
        </p>
        <div className="modal-state-actions center">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              navigate(`/login?next=${encodeURIComponent(`/listings/${listing.id}`)}`)
            }
          >
            Log in
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() =>
              navigate(`/signup?next=${encodeURIComponent(`/listings/${listing.id}`)}`)
            }
          >
            Create account
          </button>
        </div>
        <p className="muted">
          By continuing you agree to our Terms of Use and confirm you have read
          our Privacy Notice.
        </p>
      </div>
    )
  } else if (!profile) {
    content = (
      <div className="modal-state">
        <div className="state-icon">
          <IconUser size={26} />
        </div>
        <h3>Finish setting up your account</h3>
        <p>
          Choose a student account to send requests to agents. Your name and
          phone number are shared only with the agent you contact.
        </p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            onClose()
            navigate(`/welcome?next=${encodeURIComponent(`/listings/${listing.id}`)}`)
          }}
        >
          Set up my account
        </button>
      </div>
    )
  } else if (profile.role !== 'student') {
    content = (
      <div className="modal-state">
        <div className="state-icon">
          <IconShield size={26} />
        </div>
        <h3>A student account is needed</h3>
        <p>
          You are signed in as an agent. Only student accounts can send
          enquiries, book a spot or request a viewing.
          {session?.mode === 'local'
            ? ' Use the Student switch in the header to try a student request.'
            : ''}
        </p>
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Got it
        </button>
      </div>
    )
  } else {
    content = (
      <form className="request-form" onSubmit={submit}>
        <div className="request-summary">
          {listing.imageUrl ? (
            <img src={listing.imageUrl} alt="" />
          ) : (
            <span className="request-thumb-placeholder">
              <IconBed size={22} />
            </span>
          )}
          <div>
            <strong>{listing.title}</strong>
            <span>
              {listing.area} · {money(listing.priceUsd)} / month
            </span>
            <small className="request-costs">
              Deposit {money(listing.depositUsd)} · Agent fee{' '}
              {money(listing.agentFeeUsd)}
            </small>
          </div>
        </div>

        {mode === 'booking' && (
          <div className="pay-preview">
            <span className="pay-preview-icon">
              <IconWallet size={21} />
            </span>
            <div>
              <strong>You will pay {listing.agent.agencyName} directly.</strong>
              <p>
                Move-in total: {money(listing.priceUsd + listing.depositUsd + listing.agentFeeUsd)}{' '}
                (rent + deposit + agent fee). The agent confirms your spot first.
                Once confirmed, their payment details appear in My requests.
                CampusKey does not take any payment.
              </p>
            </div>
          </div>
        )}

        {mode === 'viewing' && (
          <div className="form-row two">
            <div className="field">
              <label htmlFor="viewing-date">Preferred day</label>
              <WheelDatePicker
                id="viewing-date"
                value={date}
                onChange={setDate}
                minDate={localToday()}
                maxDate={localDatePlus(365)}
                placeholder="Choose a day"
                disabled={busy}
              />
            </div>
            <div className="field">
              <label htmlFor="viewing-time">Time</label>
              <div className="input-with-icon plain">
                <IconClock size={17} />
                <SelectMenu
                  id="viewing-time"
                  value={time}
                  options={VIEWING_TIMES.map((slot) => ({
                    value: slot,
                    label: slot,
                  }))}
                  onChange={setTime}
                  disabled={busy}
                />
              </div>
            </div>
          </div>
        )}

        <div className="field">
          <label htmlFor="request-note">{copy.noteLabel}</label>
          <textarea
            id="request-note"
            rows={mode === 'enquiry' ? 5 : 3}
            required={mode === 'enquiry'}
            minLength={mode === 'enquiry' ? 5 : undefined}
            maxLength={mode === 'enquiry' ? 1000 : 500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={copy.notePlaceholder}
            disabled={busy}
          />
        </div>

        <p className="contact-hint">
          The agent will contact <strong>{profile.fullName}</strong> on{' '}
          <strong>{profile.phone}</strong>.
        </p>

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
            {busy ? 'Sending…' : copy.submit}
          </button>
        </div>
      </form>
    )
  }

  return (
    <Modal
      title={copy.title}
      eyebrow={listing.title}
      onClose={onClose}
      size="sm"
      preventClose={busy}
    >
      {content}
    </Modal>
  )
}
