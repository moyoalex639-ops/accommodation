import { useState } from 'react'
import type { Role } from '../../shared/types'
import { api, errorMessage } from '../api'
import { ProfileForm, type ProfileValues } from '../components'
import { useApp } from '../context'
import {
  IconArrow,
  IconCheck,
  IconKey,
  IconSearch,
  IconShield,
  IconUser,
} from '../icons'

export function Welcome() {
  const { session, profile, path, navigate, refreshSession, toast, pendingSignupPhone, setPendingSignupPhone } = useApp()
  const query = new URLSearchParams(path.split('?')[1] ?? '')
  const roleParam = query.get('role')
  const consentParam = query.get('consent') === '1'
  const marketingParam = query.get('marketing') === '1'
  const nextParam = query.get('next') ?? ''
  const safeNext =
    nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : ''
  const [role, setRole] = useState<Role | ''>(
    roleParam === 'agent' || roleParam === 'student' ? roleParam : '',
  )
  const mode = session?.mode
  const user = session?.user

  async function createProfile(values: ProfileValues) {
    if (!role) throw new Error('Choose an account type first.')
    await api('/api/profile', {
      method: 'PUT',
      body: JSON.stringify({ role, ...values }),
    })
    setPendingSignupPhone('')
    if (consentParam) {
      await api('/api/consent', {
        method: 'POST',
        body: JSON.stringify({
          termsAccepted: true,
          privacyAccepted: true,
          ageConfirmed: true,
          crossBorderAccepted: true,
          marketingOptIn: Boolean(values.marketingOptIn),
        }),
      })
    }
    await refreshSession()
    toast(
      role === 'agent'
        ? 'Agent account ready. Add your first home.'
        : 'Student account ready. Find a place you like.',
      'success',
    )
    const destination =
      safeNext.startsWith('/listings/')
        ? safeNext
        : role === 'agent'
          ? '/agent'
          : '/dashboard'
    navigate(destination)
  }

  if (!user) {
    return (
      <div className="welcome-page container">
        <div className="setup-card narrow-card">
          <span className="state-icon">
            <IconUser size={26} />
          </span>
          <span className="eyebrow">Join CampusKey</span>
          <h1>Sign in to get started.</h1>
          <p>
            Use your CampusKey email and password to continue. You will then choose whether
            you are a student or an agent.
          </p>
          {mode === 'neon' ? (
            <div className="modal-state-actions center">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate('/login')}
              >
                Log in
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() =>
                  navigate(
                    roleParam === 'agent' || roleParam === 'student'
                      ? `/signup?role=${roleParam}`
                      : '/signup',
                  )
                }
              >
                Create account
              </button>
            </div>
          ) : (
            <p className="muted">
              This app is still being set up. Please try again later.
            </p>
          )}
        </div>
      </div>
    )
  }

  if (profile) {
    const agent = profile.role === 'agent'
    return (
      <div className="welcome-page container">
        <div className="setup-card narrow-card">
          <span className="state-icon success">
            <IconCheck size={28} />
          </span>
          <span className="eyebrow">Account ready</span>
          <h1>You are all set, {profile.fullName.split(' ')[0]}.</h1>
          <p>
            You already have a {agent ? 'an agent' : 'a student'} account
            {agent && profile.agencyName ? ` for ${profile.agencyName}` : ''}.
            {session?.mode === 'local'
              ? ' Use the Demo switch in the header to try the other side of CampusKey.'
              : ' An account type cannot be changed after setup.'}
          </p>
          <div className="modal-state-actions center">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate(agent ? '/agent' : '/dashboard')}
            >
              {agent ? 'Open agent workspace' : 'Open my requests'}
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => navigate('/')}
            >
              Browse homes
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="welcome-page container">
      <div className="welcome-grid">
        <div className="welcome-copy">
          <span className="eyebrow">Join CampusKey</span>
          <h1>
            One account.
            <br />
            <em>Your way home.</em>
          </h1>
          <p>
            Tell us how you will use CampusKey. This keeps student requests and
            agent listings in the right place.
          </p>
          <ul className="welcome-list">
            <li>
              <span>
                <IconSearch size={16} />
              </span>
              <div>
                <strong>Students</strong>
                <p>Search homes, send enquiries, book a spot or plan a viewing.</p>
              </div>
            </li>
            <li>
              <span>
                <IconKey size={16} />
              </span>
              <div>
                <strong>Agents</strong>
                <p>List homes, answer students and manage every request.</p>
              </div>
            </li>
            <li>
              <span>
                <IconShield size={16} />
              </span>
              <div>
                <strong>Payments stay direct</strong>
                <p>Rent is paid to the agent, never through CampusKey.</p>
              </div>
            </li>
          </ul>
        </div>

        <div className="welcome-card">
          <div className="fieldset-head">
            <span className="step-chip">Step 1</span>
            <h2>How will you use CampusKey?</h2>
            <p>Choose one. It cannot be changed later.</p>
          </div>

          <div className="role-options" role="radiogroup" aria-label="Account type">
            <button
              type="button"
              role="radio"
              aria-checked={role === 'student'}
              className={`role-card${role === 'student' ? ' selected' : ''}`}
              onClick={() => setRole('student')}
            >
              <span className="role-icon">
                <IconSearch size={22} />
              </span>
              <span className="role-text">
                <strong>I am a student</strong>
                <span>Find a home near NUST and send requests to agents.</span>
              </span>
              <span className="radio-dot" aria-hidden="true" />
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={role === 'agent'}
              className={`role-card${role === 'agent' ? ' selected' : ''}`}
              onClick={() => setRole('agent')}
            >
              <span className="role-icon">
                <IconKey size={22} />
              </span>
              <span className="role-text">
                <strong>I am an agent or landlord</strong>
                <span>List student homes and manage enquiries and bookings.</span>
              </span>
              <span className="radio-dot" aria-hidden="true" />
            </button>
          </div>

          {role ? (
            <div className="role-form">
              <div className="fieldset-head compact">
                <span className="step-chip">Step 2</span>
                <h2>
                  {role === 'agent'
                    ? 'Tell students about your agency'
                    : 'Tell agents who you are'}
                </h2>
                <p>
                  {role === 'agent'
                    ? 'Your agency name, phone number and payment details are shared with students when you confirm a booking.'
                    : 'Your name and phone number are shared only with agents you contact.'}
                </p>
              </div>
              <ProfileForm
                key={role}
                role={role}
                defaultPhone={pendingSignupPhone}
                defaultMarketingOptIn={marketingParam}
                submitLabel={
                  role === 'agent' ? 'Create agent account' : 'Create student account'
                }
                onSubmit={createProfile}
              />
            </div>
          ) : (
            <p className="role-hint">
              Pick an option above to continue. It takes less than a minute.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

export function NotFound() {
  const { navigate } = useApp()
  return (
    <div className="welcome-page container">
      <div className="setup-card narrow-card">
        <span className="state-icon">
          <IconSearch size={26} />
        </span>
        <span className="eyebrow">Page not found</span>
        <h1>This page has moved out.</h1>
        <p>The link may be old, or the page may no longer exist.</p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => navigate('/')}
        >
          Back to CampusKey <IconArrow size={17} />
        </button>
      </div>
    </div>
  )
}
