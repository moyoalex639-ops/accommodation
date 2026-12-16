import type { ReactNode } from 'react'
import {
  CONTROLLER,
  LEGAL_UPDATED,
  POTRAZ,
  PRIVACY_EMAIL,
} from '../../shared/legal'
import { useApp } from '../context'
import { IconArrow, IconShield } from '../icons'

function LegalPage({
  eyebrow,
  title,
  intro,
  children,
}: {
  eyebrow: string
  title: string
  intro: string
  children: ReactNode
}) {
  const { navigate } = useApp()
  return (
    <div className="legal-page container">
      <div className="legal-card">
        <button
          type="button"
          className="btn btn-quiet btn-small legal-back"
          onClick={() => navigate('/')}
        >
          Back to CampusKey
        </button>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p className="legal-updated">Last updated: {LEGAL_UPDATED}</p>
        <p className="legal-intro">{intro}</p>
        <div className="legal-body">{children}</div>
        <div className="legal-foot">
          <IconShield size={18} />
          <p>
            Questions or requests about your personal data? Email{' '}
            <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>. You can also
            complain to POTRAZ at{' '}
            <a href={`mailto:${POTRAZ.email}`}>{POTRAZ.email}</a> or{' '}
            <a href={`mailto:${POTRAZ.altEmail}`}>{POTRAZ.altEmail}</a>, or call{' '}
            {POTRAZ.phone}.
          </p>
        </div>
      </div>
    </div>
  )
}

export function PrivacyNotice() {
  return (
    <LegalPage
      eyebrow="Privacy"
      title="Privacy Notice"
      intro="This notice explains how CampusKey collects, uses, shares and protects personal data. It is written in simple English and follows the Cyber and Data Protection Act [Chapter 12:07] (CDPA) and POTRAZ guidelines."
    >
      <section>
        <h2>1. Who is the data controller?</h2>
        <p>
          {CONTROLLER.name} is the data controller for the personal data
          described in this notice. Our address is {CONTROLLER.address}. You can
          contact us, including our Data Protection Officer, at{' '}
          <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>.
        </p>
      </section>

      <section>
        <h2>2. What personal data we collect</h2>
        <ul>
          <li>
            <strong>Account data:</strong> your name, phone number, email
            address, Neon Auth sign-in ID, account type (student or agent),
            and optional date of birth (students only).
          </li>
          <li>
            <strong>Agent listing data:</strong> agency name, contact person,
            property details, rent, deposit, agent fee, photos and payment
            details you choose to share with students after you confirm a booking.
          </li>
          <li>
            <strong>Request data:</strong> enquiries, booking requests, viewing
            dates and times, and messages you send through CampusKey.
          </li>
          <li>
            <strong>Technical data:</strong> essential cookies for sign-in and
            security, and basic server logs needed to run and protect the
            service. We do not use advertising cookies.
          </li>
        </ul>
      </section>

      <section>
        <h2>3. Why we use your data and our lawful basis</h2>
        <ul>
          <li>
            To create and secure your account, show listings, and pass your
            requests to the agent you choose. This is needed to provide the
            service you ask for.
          </li>
          <li>
            To keep student and agent accounts separate and to let agents manage
            their listings and requests. This is needed to provide the service.
          </li>
          <li>
            To send marketing updates by email, SMS or WhatsApp only if you opt
            in separately. You can opt out at any time.
          </li>
          <li>
            To meet legal duties, prevent fraud and abuse, and keep records of
            your consent.
          </li>
        </ul>
        <p>
          Where we rely on consent, it must be freely given, specific, informed
          and unambiguous. We use clear affirmative action and do not pre-tick
          consent boxes. We keep a record of who consented, when, how and what
          they agreed to.
        </p>
      </section>

      <section>
        <h2>4. Who receives your data</h2>
        <ul>
          <li>
            <strong>Neon</strong> provides the PostgreSQL database and Neon Auth
            sign-in. Neon processes account identifiers and password credentials;
            CampusKey does not store users' raw passwords.
          </li>
          <li>
            <strong>Cloudflare</strong> hosts the site and stores the database
            and listing photos.
          </li>
          <li>
            <strong>The agent you contact</strong> receives your name, phone
            number and request details so they can answer you. An agent's
            payment details are shown to you only after they confirm your
            booking.
          </li>
          <li>
            <strong>Authorities</strong> only where the law requires it.
          </li>
        </ul>
        <p>We do not sell your personal data.</p>
      </section>

      <section>
        <h2>5. Transfers outside Zimbabwe</h2>
        <p>
          Neon provides PostgreSQL and Neon Auth in AWS us-east-2 in the United
          States; Cloudflare hosts the app and stores listing photos. Zimbabwe's
          Cyber and Data Protection Act requires an adequate
          level of protection for transfers (section 28); where that is not
          available, a specific section 29 condition must apply. The 2024
          Regulations also require notice to POTRAZ of intended transfers.
        </p>
        <p>
          Before launch, CampusKey will document the transfer basis, safeguards,
          processor agreements, retention periods and security controls. A
          transfer-consent checkbox does not replace these safeguards or the
          POTRAZ notice. Data will be retained only as long as needed for the
          stated purposes or as the law requires.
        </p>
      </section>

      <section>
        <h2>6. How long we keep data</h2>
        <p>
          We keep account data while your account is active. If you ask us to
          delete your account, we delete or anonymise your data unless we must
          keep it for a legal reason or to resolve a dispute. Request records are
          kept only as long as needed for that purpose.
        </p>
      </section>

      <section>
        <h2>7. How we keep data secure</h2>
        <p>
          We use technical and organisational measures to protect personal data,
          including access controls and secure connections. The operator must
          confirm and document production controls and processor agreements
          before launch. Under the 2024 Regulations, a personal data breach must
          be reported to POTRAZ on Form DP3 within 24 hours of awareness. Where
          it is likely to create a high risk, affected people must also be told
          within 72 hours; the operator must establish and test a procedure to
          meet these deadlines.
        </p>
      </section>

      <section id="rights">
        <h2>8. Your rights</h2>
        <p>Under the CDPA you have the right to:</p>
        <ul>
          <li>be informed about how your data is used;</li>
          <li>ask for access to your personal data;</li>
          <li>ask us to correct false or misleading data;</li>
          <li>ask us to delete false or misleading data;</li>
          <li>object to processing, including direct marketing, free of charge;</li>
          <li>withdraw consent at any time; and</li>
          <li>complain to POTRAZ.</li>
        </ul>
        <p>
          To use these rights, email{' '}
          <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>. We may ask you
          to verify your identity before we act. You can change your marketing
          choice at any time in your account settings or by emailing us.
          Withdrawing consent for account data means we may need to close your
          account.
        </p>
        <p>
          You can complain to {POTRAZ.name} at{' '}
          <a href={`mailto:${POTRAZ.email}`}>{POTRAZ.email}</a> or{' '}
          <a href={`mailto:${POTRAZ.altEmail}`}>{POTRAZ.altEmail}</a>, or call{' '}
          {POTRAZ.phone}.
        </p>
      </section>

      <section>
        <h2>9. Children</h2>
        <p>
          CampusKey accounts are for people aged 18 or older. We do not
          knowingly collect personal data from a child under 18 without written
          consent from a parent or legal guardian. If you are under 18, do not
          sign up. Ask a parent or guardian to contact{' '}
          <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a> first. If we
          learn that we have collected a child's data without valid consent, we
          will delete it.
        </p>
      </section>

      <section>
        <h2>10. Marketing</h2>
        <p>
          We send marketing updates only if you give separate, optional consent.
          You can opt out at any time in your account settings or by emailing{' '}
          <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>. Opting out
          does not affect your account.
        </p>
      </section>

      <section>
        <h2>11. Changes to this notice</h2>
        <p>
          We may update this notice when our service or the law changes. We will
          show the new date at the top of this page and tell you about important
          changes.
        </p>
      </section>
    </LegalPage>
  )
}

export function TermsOfUse() {
  return (
    <LegalPage
      eyebrow="Terms"
      title="Terms of Use"
      intro="These terms explain how to use CampusKey safely and fairly. They work together with our Privacy Notice."
    >
      <section>
        <h2>1. Who can use CampusKey</h2>
        <p>
          You must be 18 years or older to create an account. Choose a student
          or agent account. You cannot change your account type later. Give true
          and current information, and keep your sign-in details safe.
        </p>
      </section>

      <section>
        <h2>2. What CampusKey does</h2>
        <p>
          CampusKey is a listing and request platform for student homes near
          NUST. We help students find homes and contact agents. We are not a
          party to any tenancy agreement, and we do not own or manage the homes.
        </p>
        <p>
          <strong>CampusKey never collects rent, deposits or agent fees.</strong>{' '}
          Pay your agent directly and always ask for a receipt. Never send money
          to someone who claims to be from CampusKey.
        </p>
      </section>

      <section>
        <h2>3. Agent responsibilities</h2>
        <ul>
          <li>List only homes you have the right to advertise.</li>
          <li>Give true details about rent, deposit, agent fee, rooms, amenities and location.</li>
          <li>Use photos you have the right to use.</li>
          <li>Answer requests fairly and do not discriminate unlawfully.</li>
          <li>
            Share payment details only after you confirm a booking, and give
            students a receipt for every payment.
          </li>
          <li>Handle students' personal data lawfully and only for their request.</li>
        </ul>
      </section>

      <section>
        <h2>4. Student responsibilities</h2>
        <ul>
          <li>Send honest enquiries, booking requests and viewing requests.</li>
          <li>Turn up for viewings you confirm, or cancel in good time.</li>
          <li>Check a home and the agent's details before you pay anything.</li>
          <li>Do not send money before you are satisfied with the home and agent.</li>
        </ul>
      </section>

      <section>
        <h2>5. Do not misuse CampusKey</h2>
        <p>
          Do not post false, abusive, illegal or misleading content. Do not
          impersonate another person, scrape the site, break its security, or use
          it to harass anyone. We may remove content or suspend accounts that
          break these terms.
        </p>
      </section>

      <section>
        <h2>6. Your content and personal data</h2>
        <p>
          You keep ownership of the content you upload. You give CampusKey
          permission to show your listings and requests so the service can work.
          Our Privacy Notice explains how we collect, use and protect personal
          data, and your rights under the Cyber and Data Protection Act [Chapter
          12:07].
        </p>
      </section>

      <section>
        <h2>7. Accounts and ending use</h2>
        <p>
          You can stop using CampusKey at any time. To ask us to close your
          account or delete your data, email{' '}
          <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>. We may suspend
          or close an account that breaks these terms or the law.
        </p>
      </section>

      <section>
        <h2>8. Limits and responsibility</h2>
        <p>
          We work to keep listings accurate and the service available, but we
          cannot promise that every listing is correct or that the service will
          always be uninterrupted. Students and agents must take reasonable care
          when dealing with each other. Nothing in these terms removes rights
          you have under Zimbabwe law.
        </p>
      </section>

      <section>
        <h2>9. Questions</h2>
        <p>
          Email <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a> or use the
          contact details on our Privacy Notice. These terms are governed by the
          laws of Zimbabwe.
        </p>
      </section>
    </LegalPage>
  )
}
