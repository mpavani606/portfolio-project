# QM Portfolio

QM Portfolio is a multilingual student and professional portfolio platform. The backend uses Node.js, Express, TypeScript, MongoDB, and Mongoose.

See [the project blueprint](docs/BLUEPRINT.md), [implementation status](docs/IMPLEMENTATION_STATUS.md), [backend architecture](docs/ARCHITECTURE_BACKEND.md), [human-readable API contract](docs/API_CONTRACT.md), and [OpenAPI contract](docs/openapi.yaml) for scope and implementation details.

## Running locally

Requirements: Node.js 20+, MongoDB 7+, and PowerShell (commands below assume the repository root).

```powershell
Copy-Item .env.example .env
# Set SESSION_SECRET to a random value of at least 32 characters.
npm ci
npm run dev
```

The API listens at `http://localhost:3000` by default. Liveness is `GET /api/health`; readiness is `GET /api/ready` and remains unavailable until MongoDB connects. Set `MONGODB_URI` to a local MongoDB database and `CLIENT_ORIGIN` to the exact frontend origin.

The system probes take no request body. `GET /api/health` returns `200 {"success":true,"data":{"status":"ok"}}`. `GET /api/ready` returns `200 {"success":true,"data":{"status":"ready"}}` when MongoDB is connected, or a detail-free `503 {"success":false,"error":{"code":"INTERNAL","message":"Service not ready"}}`. See [the API contract](docs/API_CONTRACT.md) for methods, JSON examples, and [the OpenAPI schema](docs/openapi.yaml) for every route's request and response definitions.

## Authentication and workspace flow

1. `GET /api/auth/csrf` sets a readable `qm_csrf` cookie and returns its token.
2. Send that token in the `x-csrf-token` header, along with cookies, on every unsafe request (`POST`, `PUT`, `PATCH`, or `DELETE`).
3. `POST /api/auth/register` creates a regular user and sends a verification link. Public signup cannot choose a role. In development without SMTP, the verification and password-reset links are written to the server log; use the token from that link with `POST /api/auth/verify-email` or `POST /api/auth/reset-password`.
4. `POST /api/auth/login` sets the `qm_session` cookie. It is HttpOnly, SameSite=Lax, scoped to `/api`, Secure in production, and backed by a random token stored only as a hash. `GET /api/auth/me` returns a whitelisted user and optional workspace DTO.
5. After verification and login, use `GET /api/onboarding/slug-available` and `POST /api/onboarding/workspace` to create the account's single workspace. Reserved slugs are not available.
6. `POST /api/auth/logout` clears the current session. Password reset and password change revoke all existing sessions.

Configure all five `SMTP_*` settings in `.env` to send verification and reset messages through SMTP. They must be set together. Never use development link logging in production.

## Portfolio CMS and public API

After creating a workspace, the verified owner can manage a profile and projects, skills, achievements, career entries, and goals under `/api/owner`. These endpoints read tenant identity only from the server session. Resource lists support `page`, `limit`, `q`, `status`, and allowlisted `sort` values. Publish an individual resource with `PATCH /api/owner/<resource>/:id/publish`; publish the profile with `PATCH /api/owner/profile/publish`. Draft items are excluded from public results.

Public portfolios are available at `/api/public/:slug/{profile,projects,skills,achievements,career,goals}`; individual projects use `/api/public/:slug/projects/:projectSlug`. Only published profiles/items are returned, and achievements must also have public visibility. Public response DTOs whitelist fields and honor the profile's public email/location settings. A public contact form is available at `/api/public/:slug/contact`; it is length-validated, honeypot-protected, rate-limited, and requires the CSRF double-submit header. Messages are only available in the workspace owner's inbox.

`POST /api/owner/uploads/image` accepts one JPEG, PNG, or WebP image up to 5 MB. The server verifies its extension, MIME type, and signature, strips metadata by converting it to WebP, and assigns the storage key. Its response contains `assetId` (the persisted MongoDB Asset ObjectId as a string), `key`, `url`, `width`, and `height`. Do not send a client-chosen URL. Local development uses `UPLOAD_DIR`; production requires `ASSET_STORAGE_PROVIDER=s3`, `AWS_REGION`, `S3_BUCKET`, and an HTTPS `PUBLIC_API_ORIGIN`. Use a private S3 bucket and the AWS default credential chain. Asset bytes are served through the API only while referenced by published content, including for S3.

B-5 adds owner-managed project milestones and releases. Milestones support CRUD and reordering; completing or cancelling a milestone requires a completion date, and its completion date cannot precede its start date. A project can move to `completed` only after a done milestone exists or the owner explicitly sends `confirmCompletion: true`. Releases use semantic versions, reject duplicate versions with `409 CONFLICT`, and are listed newest-first by release date then version. Per user confirmation, releases are not manually reorderable because that would conflict with their required chronological ordering. Release assets must belong to the same workspace.

Owners manage badge definitions, awards, and revocations under `/api/owner/badges`; public timeline and release data are available only for published projects and entries marked public. Public badge routes show only active definitions and public, unrevoked awards. Seed the six idempotent platform badge definitions with `npm run seed:badges`. Automatic awards require an explicit supported criteria rule and are issued as `owner_awarded` or `evidence_provided`; the API never claims `issuer_verified`. The Open-Source Contributor badge is manual and requires reviewed evidence; a repository URL alone does not award it. Manual awards require an evidence URL or note. See [the API contract](docs/API_CONTRACT.md) for request examples.

B-5 adds owner-managed project milestones and releases. Milestones support CRUD and reordering; completing or cancelling a milestone requires a completion date, and its completion date cannot precede its start date. A project can move to `completed` only after a done milestone exists or the owner explicitly sends `confirmCompletion: true`. Releases use semantic versions, reject duplicate versions with `409 CONFLICT`, and are listed newest-first by release date then version. **Approved deviation from the original B-5 prompt (Option A):** releases are automatically ordered chronologically and have no manual reorder endpoint; milestones retain manual reordering. Release assets must belong to the same workspace.

Owners manage badge definitions, awards, and revocations under `/api/owner/badges`; public timeline and release data are available only for published projects and entries marked public. Public badge routes show only active definitions and public, unrevoked awards. Seed the six idempotent platform badge definitions with `npm run seed:badges`. Automatic awards require an explicit supported criteria rule and are issued as `owner_awarded` or `evidence_provided`; the API never claims `issuer_verified`. The Open-Source Contributor badge is manual and requires reviewed evidence; a repository URL alone does not award it. Manual awards require an evidence URL or note. See [the API contract](docs/API_CONTRACT.md) for request examples.

### Learning system

Owners manage learning activities and milestones under `/api/owner/learning-activities` and `/api/owner/learning-milestones`. Activities support CRUD and filtering by `from`, `to`, `type`, and `completed`. Instants are submitted as ISO 8601 date-times with an explicit UTC offset and stored as UTC dates; every activity also stores its IANA timezone. The learning calendar uses `month=YYYY-MM&tz=<IANA timezone>` and returns one entry for each local date in the month. Timed entries are bucketed in the requested timezone. All-day entries use timezone-local midnight boundaries and keep their stored local calendar date stable across calendar timezones.

Learning milestones and activities are private by default. `GET /api/public/:slug/learning` requires an active workspace and published portfolio and includes only records explicitly marked public. Public DTOs include `publicSummary` and never include milestone `notes`, activity `privateNotes`, linked IDs, or goal progress notes. Owners can update skill practice/review fields through `PATCH /api/owner/skills/:id/status`; goal progress notes remain owner-only.

### Resume, articles, testimonials, and guestbook

The B-8 owner CMS provides `/api/owner/resumes`, `/articles`, `/testimonials`, and `/guestbook` CRUD or moderation routes. Owner calls use the verified session and active workspace; write calls also require the CSRF header. Resume upload uses multipart field `resume` plus `label` and `type`; only PDFs up to 5 MB with a `.pdf` extension, `application/pdf` MIME type, and `%PDF-` signature are accepted. Public resume downloads require `visibility: public`; private downloads use a five-minute signed URL. Switching the active resume is transactional.

Articles are stored as Markdown and published through a once-per-minute scheduler. Draft, scheduled, and archived articles are not public. Public article list/detail routes include only published content, with optional tag and pagination filters; raw HTML and active URL schemes are neutralized in output. Testimonials appear publicly only when both consent is `granted` and visibility is `public`; withdrawing consent removes them from the next public response.

For guestbook submission, first request `GET /api/public/:slug/guestbook/challenge`, wait at least two seconds, then submit the returned one-use challenge with `name`, `message`, and optional HTTP(S) `website` to `POST /api/public/:slug/guestbook`. The server does not trust client timestamps. Submissions are rate-limited to three per hour per IP and portfolio, have a two-link limit, and reject duplicate messages from the same IP. New entries remain pending until owner moderation. Owners can approve, reject, hide, report, and bulk-moderate entries; public output includes only approved entries and escapes text. Full paths and schemas are in [the API contract](docs/API_CONTRACT.md) and [OpenAPI](docs/openapi.yaml).

### Developer passport and credentials

Owners manage passport visibility with `GET` and `PUT /api/owner/passport`; public IDs can be rotated or disabled with the corresponding owner actions. Credentials support owner CRUD under `/api/owner/credentials`. A supplied verification URL is labelled `link_provided`; only the superadmin verification route can record `issuer_verified`, with its evidence. Expiry and revocation override stored statuses when responses are built. Public passport data contains only owner-enabled sections and public source records; the profile location is included only when its public-field setting permits it. The passport QR contains only the absolute frontend passport URL. Public passport and credential lookups are rate-limited. See [the API contract](docs/API_CONTRACT.md) for routes and [B-9 verification notes](docs/B9_CREDENTIAL_VERIFICATION.md) for the issuer adapter boundary.

### Recruiter mode and career readiness

Owners manage `/api/owner/recruiter-profile`, `/api/owner/career-assessments`, and `/api/owner/recommendations`. Public recruiter views are available at `/api/public/:slug/recruiter` and return only selected resources that are published (and public where the source model has a visibility setting), allowlisted public resumes, and enabled contact actions. The versioned `v1` rubric returns every input, its source, weighted breakdown, calculation formula, and the note that the score is guidance rather than a hiring prediction. Imported inputs come from workspace data; recommendations follow explicit rules and link to dashboard pages. See [the B-10 API contract](docs/API_CONTRACT.md#b-10-recruiter-mode-career-readiness-and-recommendations).

### Coding profiles and contributions

Owners manage coding profiles and contribution records under `/api/owner/coding-profiles` and `/api/owner/contributions`. Public endpoints require an active workspace and published portfolio: `/api/public/:slug/github`, `/coding-profiles`, and `/contributions`. Public DTOs omit internal cache data and provider credentials. Manually entered stats are labelled **Manually entered, not verified**; contributions are marked provider-verified only when imported by a server-side provider API.

GitHub, GitLab, and Codeforces profile stats use their official APIs; owner-entered stats are rejected for these API-backed providers. LeetCode, HackerRank, CodeChef, and other providers without an official integration are not scraped and have no unofficial API integration; their profile URLs and optional manually entered stats are labelled **Manually entered, not verified**. GitHub sync is an owner-only `POST /api/owner/integrations/github/sync` call limited to once per minute. A missing `GITHUB_TOKEN` does not prevent public REST stats; it reports the contribution graph as `not_configured`. Configure an optional server-side `GITHUB_TOKEN` only when authenticated GitHub GraphQL contribution data is needed. Never send provider tokens to the browser.

Provider responses are cached in MongoDB for six hours and use ETags where available. Rate limits and provider/network failures return the last successful cached result with `stale: true` and its last sync time. Only safe provider error codes are exposed; raw provider response bodies and credentials are not returned.

### Private job and interview tracker

The owner-only `/api/owner/job-applications` API stores private applications, status history, interviews, offers, and reminders. Every route requires the verified session and active workspace; no tracker API exists under `/api/public` or is included in public recruiter/passport responses. Server-enforced status transitions require `appliedAt` when moving to `applied`; rejected/withdrawn applications can return to saved only through the explicit reopen route. Interview instants are stored in UTC with a validated IANA timezone. CSV export escapes spreadsheet formula prefixes and omits notes unless `includeNotes=true`. Details and request/response examples are in [the API contract](docs/API_CONTRACT.md#b-11-private-job-and-interview-tracker).

Demo content is opt-in and must use an existing, empty workspace whose slug begins `demo-test-`. Set `DEMO_TENANT_SLUG` in `.env`, then run:

```powershell
npm run seed:demo
npm run seed:demo:clear
```

The seed creates explicitly labelled `DEMO` draft content, refuses production and non-empty workspaces, and records the exact inserted IDs for cleanup. Cleanup leaves unrelated workspace content in place.

### Initial superadmin

The initial platform administrator can be seeded once. Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `.env` (minimum 12 characters; both settings are required), then run:

```powershell
npm run seed:admin
```

The seed command refuses to create another superadmin. Do not put credentials in source control or command history; remove seed credentials from the environment after bootstrap. Public registration cannot create privileged accounts.

## Checks

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

The test suite requires a reachable MongoDB instance and uses a separate test database name.
