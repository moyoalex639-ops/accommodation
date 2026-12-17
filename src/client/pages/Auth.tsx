import { useState } from 'react'
import { CONTROLLER, PRIVACY_EMAIL } from '../../shared/legal'
import { api, errorMessage } from '../api'
import { clearNeonAccessToken, neonAuthClient } from '../neon-auth'
import { useApp } from '../context'
import {
  IconArrow,
  IconCheck,
  IconKey,
  IconSearch,
  IconShield,
  IconUser,
} from '../icons'

type AuthMode = 'login' | 'signup'

export function Auth({ mode: pageMode }: { mode: AuthMode }) {
  const { session, profile, path, navigate, refreshSession, switchDemo, toast } =
    useApp()
  const query = new URLSearchParams(path.split('?')[1] ?? '')
  const roleParam = query.get('role')
  const nextParam = query.get('next') ?? ''
  const safeNext =
    nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : ''
  const nextQuery = safeNext ? `?next=${encodeURIComponent(safeNext)}` : ''

  const [role, setRole] = useState<'student' | 'agent' | ''>(
    roleParam === 'agent' || roleParam === 'student' ? roleParam : '',
  )
  const [terms, setTerms] = useState(false)
  const [privacy, setPrivacy] = useState(false)
  const [age, setAge] = useState(false)
  const [crossBorder, setCrossBorder] = useState(false)
  const [marketing, setMarketing] = useState(false)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [verificationPending, setVerificationPending] = useState(false)
  const [verificationCode, setVerificationCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const mode = session?.mode
  const user = session?.user
  const signupHref = role
    ? `/signup?role=${role}${safeNext ? `&next=${encodeURIComponent(safeNext)}` : ''}`
    : `/signup${nextQuery}`

  if (mode === 'neon' && user && profile) {
    const admin = profile.role === 'admin'
    const agent = profile.role === 'agent'
    return (
      <div className="auth-page container">
        <div className="setup-card narrow-card">
          <span className="state-icon success">
            <IconCheck size={28} />
          </span>
          <span className="eyebrow">Already signed in</span>
          <h1>You are signed in, {profile.fullName.split(' ')[0]}.</h1>
          <p>
            You are using {admin ? 'an administrator' : agent ? 'an agent' : 'a student'} account. Continue
            to your workspace, or sign out to use a different account.
          </p>
          <div className="modal-state-actions center">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate(admin ? '/admin' : agent ? '/agent' : '/dashboard')}
            >
              {admin ? 'Open administration' : agent ? 'Open agent workspace' : 'Open my requests'}
            </button>
            <button type="button" className="btn btn-outline" onClick={() => void signOut()}>
              Sign out
            </button>
          </div>
        </div>
      </div>
    )
  }

  const canSignup =
    Boolean(role) &&
    (mode !== 'neon' || (email.includes('@') && password.length >= 8 && (verificationPending || fullName.trim().length >= 2))) &&
    terms &&
    privacy &&
    age &&
    crossBorder &&
    !busy &&
    mode !== 'setup'

  function signupReturnTo() {
    const params = new URLSearchParams({
      role: role || 'student',
      consent: '1',
      marketing: marketing ? '1' : '0',
    })
    if (safeNext) params.set('next', safeNext)
    return `/welcome?${params.toString()}`
  }

  async function submitSignup() {
    if (!canSignup || !role) return
    setBusy(true)
    setError('')
    try {
      if (mode === 'local') {
        await switchDemo(role)
        await api('/api/consent', {
          method: 'POST',
          body: JSON.stringify({
            termsAccepted: true,
            privacyAccepted: true,
            ageConfirmed: true,
            crossBorderAccepted: true,
            marketingOptIn: marketing,
          }),
        })
        await refreshSession()
        toast(
          role === 'agent'
            ? 'Demo agent account ready. Your consent choices are saved.'
            : 'Demo student account ready. Your consent choices are saved.',
          'success',
        )
        navigate(safeNext || (role === 'agent' ? '/agent' : '/dashboard'))
      } else if (mode === 'neon' && neonAuthClient) {
        if (verificationPending) {
          if (!/^\d{6}$/.test(verificationCode.trim())) throw new Error('Enter the 6-digit code sent to your email.')
          const verified = await neonAuthClient.emailOtp.verifyEmail({
            email: email.trim().toLowerCase(),
            otp: verificationCode.trim(),
          })
          if (verified.error) throw new Error(verified.error.message || 'That verification code is invalid or expired.')
          clearNeonAccessToken()
          const signedIn = await neonAuthClient.signIn.email({ email: email.trim().toLowerCase(), password, rememberMe: true })
          if (signedIn.error) throw new Error(signedIn.error.message || 'Email verified. Please sign in to continue.')
          const current = await refreshSession()
          await api('/api/consent', {
            method: 'POST',
            body: JSON.stringify({
              termsAccepted: true,
              privacyAccepted: true,
              ageConfirmed: true,
              crossBorderAccepted: true,
              marketingOptIn: marketing,
            }),
          })
          toast('Email verified and account created.', 'success')
          navigate(current?.profile?.role === 'admin' ? '/admin' : signupReturnTo())
          return
        }
        const result = await neonAuthClient.signUp.email({
          email: email.trim().toLowerCase(),
          password,
          name: fullName.trim(),
          callbackURL: new URL(signupReturnTo(), window.location.origin).toString(),
        })
        if (result.error) throw new Error(result.error.message || 'Could not create your account.')
        setVerificationPending(true)
        toast('Check your email for a 6-digit verification code.', 'success')
      } else {
        setError('Sign-in is not configured. Set VITE_NEON_AUTH_URL and reload the app.')
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function loginDemo(identity: 'student' | 'agent') {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await switchDemo(identity)
      toast(
        identity === 'agent'
          ? 'Signed in as the demo agent.'
          : 'Signed in as the demo student.',
        'success',
      )
      navigate(safeNext || (identity === 'agent' ? '/agent' : '/dashboard'))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function loginNeon() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (!neonAuthClient) throw new Error('Sign-in is not configured for this app.')
      const result = await neonAuthClient.signIn.email({ email: email.trim().toLowerCase(), password, rememberMe: true })
      if (result.error) throw new Error(result.error.message || 'Email or password is incorrect.')
      clearNeonAccessToken()
      const current = await refreshSession()
      toast('You are signed in.', 'success')
      navigate(safeNext || (current?.profile?.role === 'admin' ? '/admin' : current?.profile?.role === 'agent' ? '/agent' : current?.profile ? '/dashboard' : '/welcome'))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    await neonAuthClient?.signOut()
    clearNeonAccessToken()
    await refreshSession()
    navigate('/login')
  }

  if (pageMode === 'signup' && mode === 'neon' && verificationPending) {
    return (
      <div className="auth-page container auth-flow-page">
        <section className="auth-card auth-flow-card">
          <div className="fieldset-head">
            <span className="step-chip">Email verification</span>
            <h1>Enter your 6-digit code</h1>
            <p>Enter the verification code sent to your email.</p>
          </div>
          <div className="field">
            <label htmlFor="signup-code">6-digit verification code</label>
            <input
              id="signup-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={verificationCode}
              onChange={(event) =>
                setVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6))
              }
              disabled={busy}
              autoFocus
            />
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button
            type="button"
            className="btn btn-primary btn-block auth-submit"
            disabled={busy || !/^\d{6}$/.test(verificationCode)}
            onClick={() => void submitSignup()}
          >
            {busy ? 'Verifying…' : 'Verify code'}
          </button>
        </section>
      </div>
    )
  }

  return (
    <div className="auth-page container">
      <div className="auth-grid">
        <aside className="auth-copy">
          <span className="eyebrow">Privacy and consent</span>
          <h1>
            Your data.
            <br />
            <em>Your choice.</em>
          </h1>
          <p>
            We explain how personal data is used before you sign up and keep a record
            of your consent choices.
          </p>
          <ul className="welcome-list">
            <li>
              <span>
                <IconShield size={16} />
              </span>
              <div>
                <strong>Notice before collection</strong>
                <p>
                  You see who collects your data, why, who receives it and how
                  long we keep it.
                </p>
              </div>
            </li>
            <li>
              <span>
                <IconCheck size={16} />
              </span>
              <div>
                <strong>Separate choices</strong>
                <p>
                  Account consent, cross-border transfer consent and optional
                  marketing consent are not bundled together.
                </p>
              </div>
            </li>
            <li>
              <span>
                <IconUser size={16} />
              </span>
              <div>
                <strong>Your rights</strong>
                <p>
                  Ask about your data or your consent choices at{' '}
                  {PRIVACY_EMAIL}.
                </p>
              </div>
            </li>
          </ul>
          <div className="auth-contact-card">
            <strong>Data controller</strong>
            <p>
              {CONTROLLER.name}, {CONTROLLER.address}
              <br />
              <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>
            </p>
          </div>
        </aside>

        <div className="auth-card">
          <div className="auth-tabs" role="tablist" aria-label="Account access">
            <button
              type="button"
              role="tab"
              aria-selected={pageMode === 'login'}
              className={pageMode === 'login' ? 'active' : ''}
              onClick={() => navigate(`/login${nextQuery}`)}
            >
              Log in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={pageMode === 'signup'}
              className={pageMode === 'signup' ? 'active' : ''}
              onClick={() => navigate(signupHref)}
            >
              Sign up
            </button>
          </div>

          {mode === 'local' && profile && (
            <p className="auth-session-note">
              You are using the demo {profile.role} account ({profile.fullName}).
              Continuing will switch the demo account.
            </p>
          )}

          {pageMode === 'signup' ? (
            <>
              <div className="fieldset-head">
                <span className="step-chip">Create account</span>
                <h2>Join CampusKey</h2>
                <p>
                  Choose how you will use CampusKey. You must be 18 or older to
                  create an account.
                </p>
              </div>

              {mode === 'neon' && (
                <div className="auth-credentials">
                  {!verificationPending && <div className="field">
                    <label htmlFor="signup-name">Full name</label>
                    <input id="signup-name" type="text" autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} disabled={busy} />
                  </div>}
                  <div className="field">
                    <label htmlFor="signup-email">Email</label>
                    <input id="signup-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} disabled={busy || verificationPending} />
                  </div>
                  <div className="field">
                    <label htmlFor="signup-password">Password</label>
                    <input id="signup-password" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy || verificationPending} />
                    <small className="field-hint">Use at least 8 characters. We will email you a verification code.</small>
                  </div>
                  {verificationPending && <div className="field">
                    <label htmlFor="signup-code">Email verification code</label>
                    <input id="signup-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={verificationCode} onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6))} disabled={busy} />
                  </div>}
                </div>
              )}

              <div
                className="role-options"
                role="radiogroup"
                aria-label="Account type"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={role === 'student'}
                  className={`role-card${role === 'student' ? ' selected' : ''}`}
                  onClick={() => setRole('student')}
                  disabled={busy}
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
                  disabled={busy}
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

              <div className="privacy-panel">
                <div className="privacy-panel-head">
                  <span className="privacy-panel-icon">
                    <IconShield size={18} />
                  </span>
                  <div>
                    <strong>Privacy notice at a glance</strong>
                    <span>
                      Your information before you create an account
                    </span>
                  </div>
                </div>
                <ul className="privacy-points">
                  <li>
                    <strong>Who collects your data:</strong> {CONTROLLER.name},{' '}
                    {CONTROLLER.address}. Contact:{' '}
                    <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>.
                  </li>
                  <li>
                    <strong>What we collect and why:</strong> your name, phone,
                    email and sign-in ID to create and secure your account; your
                    role to keep student and agent accounts separate; date of
                    birth (optional, students only) for account support; listing
                    details and photos (agents) to publish homes; request details
                    to send to the agent you choose.
                  </li>
                  <li>
                    <strong>Is it compulsory?</strong> Yes for account data. If
                    you do not give it, you cannot create an account. Date of
                    birth is optional.
                  </li>
                  <li>
                    <strong>Who receives it:</strong> Neon (database and sign-in),
                    Cloudflare (hosting and storage), and the agent you contact
                    (your name, phone and request). We do not sell your data.
                  </li>
                  <li>
                    <strong>Outside Zimbabwe:</strong> Neon processes the
                    database and sign-in service in AWS us-east-2 in the United
                    States. Cloudflare also processes site and photo data
                    outside Zimbabwe. Transfer safeguards and processor terms
                    must be confirmed before public launch.
                  </li>
                  <li>
                    <strong>How long:</strong> while your account is active, and
                    only as long as needed or as the law requires.
                  </li>
                  <li>
                    <strong>Your rights:</strong> access, correction, deletion of
                    false or misleading data, objection and withdrawal of consent.
                    See the full Privacy Notice for details.
                  </li>
                </ul>
                <a
                  className="text-link"
                  href="/privacy"
                  target="_blank"
                  rel="noreferrer"
                >
                  Read the full Privacy Notice <IconArrow size={14} />
                </a>
              </div>

              <fieldset className="consent-fieldset">
                <legend>Your consent choices</legend>
                <label className="consent-check">
                  <input
                    type="checkbox"
                    checked={terms}
                    onChange={(event) => setTerms(event.target.checked)}
                    disabled={busy}
                  />
                  <span>
                    I have read and agree to the{' '}
                    <a href="/terms" target="_blank" rel="noreferrer">
                      Terms of Use
                    </a>{' '}
                    and the{' '}
                    <a href="/privacy" target="_blank" rel="noreferrer">
                      Privacy Notice
                    </a>
                    . <em className="consent-tag">Required</em>
                  </span>
                </label>
                <label className="consent-check">
                  <input
                    type="checkbox"
                    checked={privacy}
                    onChange={(event) => setPrivacy(event.target.checked)}
                    disabled={busy}
                  />
                  <span>
                    I consent to CampusKey collecting and using my personal data
                    for the account, listing and request purposes explained
                    above. <em className="consent-tag">Required</em>
                  </span>
                </label>
                <label className="consent-check">
                  <input
                    type="checkbox"
                    checked={age}
                    onChange={(event) => setAge(event.target.checked)}
                    disabled={busy}
                  />
                  <span>
                    <strong>I am 18 years or older.</strong> I understand that
                    CampusKey does not create accounts for children without
                    written consent from a parent or guardian.{' '}
                    <em className="consent-tag">Required</em>
                  </span>
                </label>
                <label className="consent-check">
                  <input
                    type="checkbox"
                    checked={crossBorder}
                    onChange={(event) => setCrossBorder(event.target.checked)}
                    disabled={busy}
                  />
                  <span>
                    <strong>Cross-border transfer consent.</strong> I understand that
                    service providers may process my personal data outside Zimbabwe,
                    as explained in the Privacy Notice, and I consent to that processing.
                    <em className="consent-tag">Required</em>
                  </span>
                </label>
                <div className="consent-optional">
                  <span className="consent-optional-label">
                    Optional — not required to create an account
                  </span>
                  <label className="consent-check">
                    <input
                      type="checkbox"
                      checked={marketing}
                      onChange={(event) => setMarketing(event.target.checked)}
                      disabled={busy}
                    />
                    <span>
                      I agree to receive updates about CampusKey by email, SMS or
                      WhatsApp. I can opt out at any time in my account settings
                      or by contacting {PRIVACY_EMAIL}.
                    </span>
                  </label>
                </div>
              </fieldset>

              <p className="consent-note">
                You can withdraw consent at any time. Withdrawing consent for
                account data means we may need to close your account. Contact{' '}
                <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>.
              </p>

              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}

              <button
                type="button"
                className="btn btn-primary btn-block auth-submit"
                disabled={!canSignup}
                onClick={() => void submitSignup()}
              >
                {busy
                  ? 'Please wait…'
                  : mode === 'local'
                    ? role
                      ? `Create demo ${role} account`
                      : 'Choose an account type'
                    : mode === 'neon'
                      ? verificationPending ? 'Verify email and continue' : 'Create account'
                      : 'Sign-in not set up yet'}
                {!busy && mode !== 'setup' && <IconArrow size={17} />}
              </button>
              <p className="auth-fineprint">
                {mode === 'local'
                  ? 'Local preview: this switches to the demo account and saves your consent choices with it.'
                  : verificationPending ? 'Enter the code emailed to you to verify your account.' : 'Your password is protected by Neon Auth. Email verification is required.'}
              </p>
            </>
          ) : (
            <>
              <div className="fieldset-head">
                <span className="step-chip">Welcome back</span>
                <h2>Log in to CampusKey</h2>
                <p>Sign in using the email address and password for your CampusKey account.</p>
              </div>

              {mode === 'neon' && (
                <div className="auth-credentials">
                  <div className="field">
                    <label htmlFor="login-email">Email</label>
                    <input id="login-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} disabled={busy} />
                  </div>
                  <div className="field">
                    <label htmlFor="login-password">Password</label>
                    <input id="login-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} />
                  </div>
                </div>
              )}

              {mode === 'local' ? (
                <div className="auth-demo-options">
                  <button
                    type="button"
                    className="btn btn-primary btn-block"
                    disabled={busy}
                    onClick={() => void loginDemo('student')}
                  >
                    <IconSearch size={17} />
                    {busy ? 'Please wait…' : 'Continue as demo student'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-block"
                    disabled={busy}
                    onClick={() => void loginDemo('agent')}
                  >
                    <IconKey size={17} />
                    Continue as demo agent
                  </button>
                </div>
              ) : mode === 'neon' ? (
                <button
                  type="button"
                  className="btn btn-primary btn-block auth-submit"
                  disabled={busy || !email || !password}
                  onClick={() => void loginNeon()}
                >
                  {busy ? 'Signing in…' : 'Sign in'} {!busy && <IconArrow size={17} />}
                </button>
              ) : (
                <p className="muted">
                  Sign-in is not set up for this preview yet.
                </p>
              )}

              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}

              <p className="auth-switch auth-forgot-password">
                <button
                  type="button"
                  className="text-link"
                  onClick={() => navigate('/forgot-password')}
                >
                  Forgot password?
                </button>
              </p>

              <div className="auth-notice">
                <strong>Before you sign in</strong>
                <p>
                  By signing in, you agree to our{' '}
                  <a href="/terms" target="_blank" rel="noreferrer">
                    Terms of Use
                  </a>{' '}
                  and confirm you have read our{' '}
                  <a href="/privacy" target="_blank" rel="noreferrer">
                    Privacy Notice
                  </a>
                  . You can change your marketing choice in account settings
                  after you sign in.
                </p>
              </div>

              <div className="auth-security">
                <IconShield size={17} />
                <p>
                  CampusKey will never ask for your password, bank PIN
                  or EcoCash PIN. Rent is paid directly to your agent.
                </p>
              </div>

              <p className="auth-switch">
                New to CampusKey?{' '}
                <button
                  type="button"
                  className="text-link"
                  onClick={() => navigate(signupHref)}
                >
                  Create an account
                </button>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}


export function PasswordReset({ mode }: { mode: 'request' | 'reset' }) {
  const { navigate } = useApp()
  const params = new URLSearchParams(window.location.search)
  const token = params.get('token') ?? ''
  const invalidToken = params.get('error') === 'INVALID_TOKEN'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [complete, setComplete] = useState(false)

  async function submit() {
    if (busy || !neonAuthClient) {
      if (!neonAuthClient) setError('Password recovery is not available right now.')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (mode === 'request') {
        const result = await neonAuthClient.requestPasswordReset({
          email: email.trim().toLowerCase(),
          redirectTo: new URL('/reset-password', window.location.origin).toString(),
        })
        if (result.error) throw new Error(result.error.message || 'Could not send reset instructions.')
        setSent(true)
      } else {
        if (!token || invalidToken) throw new Error('This reset link is invalid or expired. Request a new one.')
        if (password.length < 8) throw new Error('Use a password with at least 8 characters.')
        if (password !== confirmPassword) throw new Error('The passwords do not match.')
        const result = await neonAuthClient.resetPassword({ newPassword: password, token })
        if (result.error) throw new Error(result.error.message || 'Could not reset your password.')
        setComplete(true)
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page container auth-flow-page">
      <section className="auth-card auth-flow-card">
        <div className="fieldset-head">
          <span className="step-chip">Account access</span>
          <h1>{mode === 'request' ? 'Forgot your password?' : complete ? 'Password updated' : 'Choose a new password'}</h1>
          <p>
            {mode === 'request'
              ? sent
                ? 'If an account uses that email, reset instructions are on the way.'
                : 'Enter your account email and we will send you a password reset link.'
              : complete
                ? 'Your password has been changed. You can now sign in.'
                : 'Choose a new password to finish recovering your account.'}
          </p>
        </div>

        {!sent && !complete && mode === 'request' && (
          <div className="field">
            <label htmlFor="reset-email">Email</label>
            <input
              id="reset-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={busy}
            />
          </div>
        )}

        {!complete && mode === 'reset' && (
          <div className="auth-credentials">
            <div className="field">
              <label htmlFor="reset-password">New password</label>
              <input
                id="reset-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={busy || invalidToken || !token}
              />
              <small className="field-hint">Use at least 8 characters.</small>
            </div>
            <div className="field">
              <label htmlFor="reset-password-confirm">Confirm new password</label>
              <input
                id="reset-password-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                disabled={busy || invalidToken || !token}
              />
            </div>
          </div>
        )}

        {invalidToken && mode === 'reset' && (
          <p className="form-error" role="alert">
            This reset link is invalid or expired. Request a new one to continue.
          </p>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}

        {!sent && !complete && (
          <button
            type="button"
            className="btn btn-primary btn-block auth-submit"
            disabled={busy || (mode === 'request' ? !email.includes('@') : !token || invalidToken || password.length < 8 || password !== confirmPassword)}
            onClick={() => void submit()}
          >
            {busy
              ? 'Please wait…'
              : mode === 'request'
                ? 'Send reset link'
                : 'Update password'}
          </button>
        )}

        {(sent || complete || invalidToken || (mode === 'reset' && !token)) && (
          <button
            type="button"
            className="btn btn-outline btn-block"
            onClick={() => navigate(mode === 'reset' ? '/forgot-password' : '/login')}
          >
            {mode === 'reset' ? 'Request another reset link' : 'Back to sign in'}
          </button>
        )}
        {(mode === 'request' && !sent || mode === 'reset' && !complete && !invalidToken && token) && (
          <p className="auth-switch">
            <button type="button" className="text-link" onClick={() => navigate('/login')}>
              Back to sign in
            </button>
          </p>
        )}
      </section>
    </div>
  )
}
