# CampusKey

CampusKey helps NUST students find accommodation listed by local agents. Students can search homes, send enquiries, request a spot, or ask for a viewing on a chosen day and time. Agents publish homes with a photo and location, then manage every request from one workspace.

**Payments stay with the agent.** CampusKey does not collect rent, deposits or booking fees. When an agent confirms a booking, the student sees that agent's payment details in their own account and pays the agent directly.

CampusKey is a React, Vite and Hono app on Cloudflare Workers. Neon provides PostgreSQL and Neon Auth email/password sign-in. Cloudflare R2 stores listing photos. The production database schema is provisioned; the app does not use SQLite or D1.

## Run locally

```sh
npm install
npm run dev
```

Open the URL that Vite prints (normally `http://127.0.0.1:5173`).

Demo identities and sample properties are disabled by default (`ENABLE_DEMO_MODE=false`). They are not present in the Neon database. To deliberately run the old local preview, remove the database/auth values and set `ENABLE_DEMO_MODE=true`; do not do this when preparing production.

Local demo seeding is disabled. The project starts with no demo profiles, listings or requests; users create real accounts and agents publish their own properties.

### Checks

```sh
npm run typecheck
npm test
npm run build
```

`bun test` runs the API against an in-memory PostgreSQL-compatible database (`pg-mem`). It does not test a production Neon database.

## What students can do

- Search by area, street, residence name, room type and monthly rent.
- Sort by newest, rent or distance to NUST, and hide fully booked homes.
- Open a home to see its photo, address, distance, amenities and agent contact.
- Send an enquiry with a question.
- Request a spot. Pending requests do not take a spot; the agent must confirm.
- Request a viewing on a future date at an hour between 08:00 and 18:00.
- Track all requests in **My requests** and cancel a pending or confirmed booking or viewing.
- See the agent's payment details only after the agent confirms a booking.

## What agents can do

- Create an agent account with an agency name, phone number and direct payment details.
- Publish, edit, pause (set spots to 0) and delete homes.
- Upload a cover and up to four additional photos per home (JPG, PNG or WebP, up to 3 MB each). Photos are stored in the `FILES` R2 bucket. Listings work without a photo too.
- Mark enquiries as replied or closed.
- Confirm or decline bookings and viewings; mark confirmed viewings as completed.
- Confirming a booking takes one spot. Cancelling a confirmed booking returns the spot. A listing with open booking or viewing requests cannot be deleted.

## Project layout

- `src/worker/app.ts` — public and private API routes, input validation and authorization.
- `src/worker/db.ts` — PostgreSQL schema and row mappers.
- `src/worker/seed.ts` — local-preview sample data (never called on hosted sites).
- `src/worker/auth.ts` — verifies Neon Auth JWTs and bootstraps the configured verified admin email.
- `src/client/` — React interface: landing/search page, listing page, student dashboard, agent workspace, account setup, sign-up/log-in pages and legal pages.
- `src/shared/` — types, room types, amenities, photo URL helpers and operator/POTRAZ contact details.
- `public/demo/` — demo photos and hero image for local preview.
- `tests/app.test.ts` — API tests.

## Data and auth notes

- Private API routes authenticate every request, check the request origin on writes, and scope data by the signed-in user's `sub`.
- Roles are `student`, `agent` or `admin`. Admin access is bootstrapped only for the verified email configured in `ADMIN_EMAILS` (or an auth subject in `ADMIN_SUBS`). Admins can change student/agent roles and delete non-admin accounts, including their Neon Auth credentials.
- Request rows keep a snapshot of the listing title, area and price, so history stays readable if a listing is removed.
- Agent payment details are never returned by public listing endpoints. They are returned on a student's own booking request and on the agent's own request list.
- The demo data uses Bulawayo-area names (Ascot, Selborne, Hillside, Famona, Bradfield, Parklands) and USD monthly rent as a reasonable assumption for NUST. Change `src/worker/seed.ts` and `AREA_SUGGESTIONS` in `src/shared/types.ts` if your campus uses other areas or currency.

For local development, copy `.dev.vars.example` to `.dev.vars` and set `DATABASE_URL` to a Neon connection string. Copy `.env.example` to `.env` to set the public `VITE_NEON_AUTH_URL`. Keep `.dev.vars` and `.env` private. The app already has the database and Neon Auth URLs for the connected Neon project; deployers must provide `DATABASE_URL` as a Cloudflare Worker secret. Demo seeding is disabled.

## Sign-up, log-in and POTRAZ-aligned privacy

Routes `/signup` and `/login` provide the account access pages. They include a layered privacy notice, separate required consent boxes for account processing, age (18+) and cross-border transfer, plus an unbundled optional marketing choice. Consent boxes are never pre-ticked. `/privacy` and `/terms` hold the full Privacy Notice and Terms of Use.

Consent is recorded in `profiles` (`terms_accepted_at`, `privacy_accepted_at`, `age_confirmed_at`, `cross_border_consent_at`, `marketing_opt_in`, `marketing_updated_at`) through `POST /api/consent`. Marketing consent can be changed in account settings. Neon Auth handles password storage and verification; CampusKey never stores raw passwords. Sign-up requires email verification. The verified `moyoalex639@gmail.com` account is assigned the admin role automatically; the owner must register/sign in to create the credential record.

Before launch, the operator must confirm the real controller details and complete the legal steps that code cannot do:

- Replace the placeholder contact details in `src/shared/legal.ts` (`privacy@campuskey.co.zw` and the Bulawayo address) with the real operator name, address, email and Data Protection Officer details.
- Obtain the applicable POTRAZ data-controller licence, appoint and notify a qualified Data Protection Officer on Form DP2, and notify POTRAZ of processing activities.
- Confirm processor locations and safeguards. The connected Neon project is in AWS us-east-2 (United States). Notify POTRAZ of intended transfers and establish a lawful transfer basis under sections 28–29 before public cross-border processing; a checkbox alone does not establish destination adequacy. Put written data processing agreements in place with Neon and Cloudflare.
- Keep a record of processing activities, retention periods, and a data-subject request procedure. Establish tested breach detection and response, including Form DP3 to POTRAZ within 24 hours and high-risk data-subject notice within 72 hours.
- Have a Zimbabwean lawyer review the Privacy Notice and Terms of Use. The text is a compliance-aligned template, not legal advice.

## Deploy to Cloudflare Workers

Publishing has not been done. For a live deployment:

1. In Cloudflare Workers Builds, use install command `npm ci` and build command `npm run build`. Remove any stale `bun.lock` from the connected repository; this project uses `package-lock.json`.
2. Create the `campuskey-photos` R2 bucket or update the name in `wrangler.jsonc`.
3. Add the production app origin to Neon Auth trusted domains. The two local development origins are already trusted.
4. Set `DATABASE_URL` as a Cloudflare Worker secret. `ADMIN_EMAILS`, `ENABLE_DEMO_MODE=false`, Neon Auth JWKS and issuer are in `wrangler.jsonc`.
5. Build with `npm run build` and deploy with Wrangler. `deploy.json` describes the bundled Worker and assets.
6. Register and verify the admin email in the app, then confirm role management, deletion, bookings and photo uploads with real accounts. Do not publish sample properties as real homes.

The hosted Worker needs the `DATABASE_URL` secret and the production origin must be trusted by Neon Auth. Without the database binding, private API operations remain unavailable. The schema was created in the connected Neon database with no demo profiles, listings or requests.
