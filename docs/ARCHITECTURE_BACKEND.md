# Backend Architecture and Implementation Audit

<<<<<<< HEAD
Updated: 2026-11-26  
Scope: Verified backend foundation, authentication/workspace onboarding, portfolio CMS/public API, and B-5 project timelines/releases/badges. The original `backend/` directory remains unchanged.
=======
Updated during the B-6 repair.
Scope: Backend foundation, authentication/workspace onboarding, portfolio CMS/public API, B-5 project timelines/releases/badges, B-6 learning, and the pre-existing B-7 coding-profile/provider integrations. The original `backend/` directory remains unchanged.
>>>>>>> 97570f04 (folio)

## Current tree

```text
server/src/
  app.ts
  server.ts
  config/
    database.ts
    env.ts
  middleware/
    auth.ts
    auth-rate-limit.ts
    contact-rate-limit.ts
    csrf-header-hook.ts
    error-handler.ts
    image-upload.ts
    rate-limit.ts
    request-id.ts
    validate.ts
  models/
    index.ts
    portfolio.ts
<<<<<<< HEAD
    timeline-badges.ts
=======
    learning.ts
    timeline-badges.ts
    coding-profiles.ts
>>>>>>> 97570f04 (folio)
    session.ts
    tenant.ts
    user.ts
  modules/
    admin/
      seed-admin.service.ts
      seed-demo.service.ts
    assets/
      storage.ts
    auth/
      auth.service.ts
    portfolio/
      owner-resource.ts
      relations.ts
      serializers.ts
    badges/
      award.service.ts
      seed-platform-badges.ts
<<<<<<< HEAD
=======
    learning/
      serializers.ts
      time.ts
    integrations/
      provider-sync.service.ts
>>>>>>> 97570f04 (folio)
    mail-service.ts
  routes/
    auth.routes.ts
    onboarding.routes.ts
    owner-content.routes.ts
    owner-timeline-badges.routes.ts
<<<<<<< HEAD
=======
    owner-learning.routes.ts
    public-learning.routes.ts
    owner-coding-profiles.routes.ts
    public-coding-profiles.routes.ts
>>>>>>> 97570f04 (folio)
    owner-upload.routes.ts
    owner.routes.ts
    public.routes.ts
  seed/
    admin.ts
    clear-demo.ts
    demo.ts
    badges.ts
  tests/
    app.test.ts
    auth.test.ts
    fixtures/
      tenant-record.ts
    helpers/
      assert-tenant-isolation.ts
      tenant-model-isolation.ts
    coding-profiles.test.ts
    portfolio.test.ts
    timeline-badges.test.ts
<<<<<<< HEAD
=======
    learning.test.ts
>>>>>>> 97570f04 (folio)
    setup.ts
  types/
    express.d.ts
  utils/
    api-error.ts
    async-handler.ts
    cookies.ts
    logger.ts
    request-context.ts
    response.ts
    tenant-scoped.ts
    tokens.ts
shared/
  api.ts
  auth.ts
  coding-profiles.ts
  onboarding.ts
  portfolio.ts
  timeline-badges.ts
<<<<<<< HEAD
=======
  learning.ts
>>>>>>> 97570f04 (folio)
  user.ts
.github/workflows/backend.yml
```

`app.ts` configures Express without opening a listener; `server.ts` validates environment settings, connects Mongoose, listens, and handles graceful shutdown. Shared Zod schemas define auth, onboarding, owner-resource, upload, contact, learning, coding-profile, contribution, and list-query contracts. Models persist accounts, workspaces, sessions, portfolio and learning records, provider profile/cache data, assets, and the demo cleanup manifest. Route handlers use session-derived tenant identity and explicit owner/public DTO serializers.

## API inventory

All implemented API routes use the global rate limiter. Unsafe methods require the double-submit CSRF cookie/header check. Owner endpoints require an authenticated, verified user and active workspace; the tenant ID comes only from the server session. Public JSON endpoints use explicit serializers, and asset bytes are served only for active workspaces while a published resource references them. This is a source inventory, not a claim that every route was runtime-tested in this repair; current checks are recorded separately and older test results remain historical.

| Endpoint | Exists? | Auth | Validation | Ownership check | Rate limit | DTO whitelist | Source inventory |
|---|---|---|---|---|---|---|---|
<<<<<<< HEAD
| `GET /api/health`, `GET /api/ready` | Yes | Public | No input | N/A | Global | Fixed status/error envelope | working |
| `GET /api/auth/csrf` | Yes | Public | No input | N/A | Global | Token response | working |
| `/api/auth/{register,verify-email,resend-verification,login,logout,me,forgot-password,reset-password,change-password}` | Yes | Public or session; CSRF for unsafe | Shared Zod schemas | Session/token-derived | Global + route-specific auth limiters | User/tenant/message allowlists | working |
| `/api/onboarding/slug-available`, `/api/onboarding/workspace` | Yes | Verified session | Shared Zod query/body | Owner ID from session; one tenant per user | Global | Tenant response fields only | working |
| `GET /api/owner/overview` | Yes | Verified session + active tenant | No input | Tenant from session | Global | Explicit counts/checklist | working |
| `GET, PUT /api/owner/profile`; `PATCH /api/owner/profile/publish` | Yes | Verified session + active tenant; CSRF for writes | Shared Zod schemas | Tenant from session | Global | Explicit profile DTO | working |
| `GET, POST /api/owner/{projects,skills,achievements,career,goals}` | Yes | Verified session + active tenant; CSRF for writes | Shared Zod query/body schemas | `tenantScoped` | Global | Resource-specific owner DTO | working |
| `GET, PATCH, DELETE /api/owner/{resource}/:id`; `PATCH /api/owner/{resource}/:id/publish` | Yes | Verified session + active tenant; CSRF for writes | Shared Zod params/body schemas | `_id` and `tenantId` are queried together | Global | Resource-specific owner DTO | working |
| `PATCH /api/owner/projects/reorder` | Yes | Verified session + active tenant + CSRF | Shared Zod body schema | Every project ID checked within session tenant | Global | Project owner DTOs | working |
| `GET /api/owner/messages`; `PATCH, DELETE /api/owner/messages/:id` | Yes | Verified session + active tenant; CSRF for writes | Shared Zod query/params/body schemas | Tenant in every inbox query/write | Global | Inbox DTO omits IP hash and tenant ID | working |
| `POST /api/owner/uploads/image` | Yes | Verified session + active tenant + CSRF | Multipart, size, extension/MIME/signature checks; Sharp decode | Storage key and Asset row use session tenant | Global | Asset key, URL, dimensions only | working |
| `GET /api/public/:slug/profile` | Yes | Public | Shared Zod slug | Active tenant lookup | Global | Profile whitelist honors email/location settings | working |
| `GET /api/public/:slug/projects`, `GET /api/public/:slug/projects/:projectSlug` | Yes | Public | Shared Zod params/query | Active tenant and tenant-scoped published record | Global | Project whitelist | working |
| `GET /api/public/:slug/{skills,achievements,career,goals}` | Yes | Public | Shared Zod params/query | Active tenant and tenant-scoped published records; achievement visibility checked | Global | Per-resource public whitelist | working |
| `POST /api/public/:slug/contact` | Yes | Public + CSRF | Shared Zod body; honeypot and length checks | Active tenant from requested public slug | Global + contact limiter | Accepted/message response only | working |
| `GET /api/public/assets/:key` | Yes | Public | Shared Zod key | Asset must belong to active tenant and a published reference | Global | WebP bytes only | working |
| `/api/owner/projects/:projectId/milestones` CRUD; `PATCH .../milestones/reorder` | Yes | Verified session + active tenant; CSRF for writes | Shared timeline Zod schemas | Every operation scopes tenant + parent project; reorder IDs checked within project | Global | Explicit milestone owner DTO | working |
| `/api/owner/projects/:projectId/releases` CRUD | Yes | Verified session + active tenant; CSRF for writes | Shared release Zod schemas | Every operation scopes tenant + parent project; asset IDs checked against tenant | Global | Explicit release owner DTO | working |
| `GET /api/owner/badges`; `POST /api/owner/badges/definitions`, `/award`; `POST /api/owner/badges/:id/revoke` | Yes | Verified session + active tenant; CSRF for writes | Shared badge Zod schemas | Definition scope and every UserBadge mutation use session tenant; platform definitions are read-only | Global | Owner badge/definition DTOs | working |
| `GET /api/public/:slug/projects/:projectSlug/{timeline,releases}` | Yes | Public | Shared Zod slug/project params | Active tenant, published profile/project, and tenant-scoped children | Global | Public milestone/release allowlists; private notes omitted | working |
| `GET /api/public/:slug/badges`, `GET .../badges/:badgePublicId` | Yes | Public | Shared Zod slug/public ID | Active tenant and published profile; only active definitions, public awards, and non-revoked records | Global | Public badge DTO; no tenant/evidence note/revocation reason | working |
| Admin account management beyond bootstrap | No | Admin only, proposed | Missing | Missing | Missing | Missing | missing |
| Score, QR, resume, timeline, analytics, certificate-verification workflows | No | Mixed, proposed | Missing | Missing | Missing | Missing | missing |
| AI suggestions, collaboration, visitor feedback, reports, PDF export | No | Mixed or unspecified in blueprint | Missing | Missing | Missing | Missing | missing |
=======
| `GET /api/health`, `GET /api/ready` | Yes | Public | No input | N/A | Global | Fixed status/error envelope | implemented |
| `GET /api/auth/csrf` | Yes | Public | No input | N/A | Global | Token response | implemented |
| `/api/auth/{register,verify-email,resend-verification,login,logout,me,forgot-password,reset-password,change-password}` | Yes | Public or session; CSRF for unsafe | Shared Zod schemas | Session/token-derived | Global + route-specific auth limiters | User/tenant/message allowlists | implemented |
| `/api/onboarding/slug-available`, `/api/onboarding/workspace` | Yes | Verified session | Shared Zod query/body | Owner ID from session; one tenant per user | Global | Tenant response fields only | implemented |
| `GET /api/owner/overview` | Yes | Verified session + active tenant | No input | Tenant from session | Global | Explicit counts/checklist | implemented |
| `GET, PUT /api/owner/profile`; `PATCH /api/owner/profile/publish` | Yes | Verified session + active tenant; CSRF for writes | Shared Zod schemas | Tenant from session | Global | Explicit profile DTO | implemented |
| `GET, POST /api/owner/{projects,skills,achievements,career,goals}` | Yes | Verified session + active tenant; CSRF for writes | Shared Zod query/body schemas | `tenantScoped` | Global | Resource-specific owner DTO | implemented |
| `GET, PATCH, DELETE /api/owner/{resource}/:id`; `PATCH /api/owner/{resource}/:id/publish` | Yes | Verified session + active tenant; CSRF for writes | Shared Zod params/body schemas | `_id` and `tenantId` are queried together | Global | Resource-specific owner DTO | implemented |
| `PATCH /api/owner/projects/reorder` | Yes | Verified session + active tenant + CSRF | Shared Zod body schema | Every project ID checked within session tenant | Global | Project owner DTOs | implemented |
| `GET /api/owner/messages`; `PATCH, DELETE /api/owner/messages/:id` | Yes | Verified session + active tenant; CSRF for writes | Shared Zod query/params/body schemas | Tenant in every inbox query/write | Global | Inbox DTO omits IP hash and tenant ID | implemented |
| `POST /api/owner/uploads/image` | Yes | Verified session + active tenant + CSRF | Multipart, size, extension/MIME/signature checks; Sharp decode | Storage key and Asset row use session tenant | Global | Asset key, URL, dimensions only | implemented |
| `GET /api/public/:slug/profile` | Yes | Public | Shared Zod slug | Active tenant lookup | Global | Profile whitelist honors email/location settings | implemented |
| `GET /api/public/:slug/projects`, `GET /api/public/:slug/projects/:projectSlug` | Yes | Public | Shared Zod params/query | Active tenant and tenant-scoped published record | Global | Project whitelist | implemented |
| `GET /api/public/:slug/{skills,achievements,career,goals}` | Yes | Public | Shared Zod params/query | Active tenant and tenant-scoped published records; achievement visibility checked | Global | Per-resource public whitelist | implemented |
| `/api/owner/learning-activities` CRUD | Yes | Verified session + active tenant; CSRF for writes | Shared schemas validate ISO instants, IANA timezone, date order, filters, and all-day boundaries | Every record query includes session tenant; linked skills checked within tenant | Global | Owner DTO; private notes only returned to owner | tested in current repair |
| `/api/owner/learning-milestones` CRUD | Yes | Verified session + active tenant; CSRF for writes | Shared schemas validate dates, status, visibility, and IDs | Every record query includes session tenant; linked skills/achievements checked within tenant | Global | Owner DTO; notes only returned to owner | tested in current repair |
| `GET /api/owner/learning-calendar?month=&tz=` | Yes | Verified session + active tenant | Validated month and IANA timezone | Activities and milestones scoped to session tenant | Global | Owner event DTOs | tested in current repair |
| `PATCH /api/owner/skills/:id/status` | Yes | Verified session + active tenant + CSRF | Shared skill status schema; validates status, instant, and review interval | `_id` and `tenantId` are queried together | Global | Skill learning status fields only | tested in current repair |
| `POST /api/public/:slug/contact` | Yes | Public + CSRF | Shared Zod body; honeypot and length checks | Active tenant from requested public slug | Global + contact limiter | Accepted/message response only | implemented |
| `GET /api/public/:slug/learning` | Yes | Public; requires active tenant and published profile | Shared slug schema | Tenant derived from active slug and applied to every query | Global | Public-only DTOs include publicSummary and omit notes, privateNotes, relation IDs | tested in current repair |
| `GET /api/public/assets/:key` | Yes | Public | Shared Zod key | Asset must belong to active tenant and a published reference | Global | WebP bytes only | implemented |
| `/api/owner/projects/:projectId/milestones` CRUD; `PATCH .../milestones/reorder` | Yes | Verified session + active tenant; CSRF for writes | Shared timeline Zod schemas | Every operation scopes tenant + parent project; reorder IDs checked within project | Global | Explicit milestone owner DTO | implemented |
| `/api/owner/projects/:projectId/releases` CRUD | Yes | Verified session + active tenant; CSRF for writes | Shared release Zod schemas | Every operation scopes tenant + parent project; asset IDs checked against tenant | Global | Explicit release owner DTO | implemented |
| `GET /api/owner/badges`; `POST /api/owner/badges/definitions`, `/award`; `POST /api/owner/badges/:id/revoke` | Yes | Verified session + active tenant; CSRF for writes | Shared badge Zod schemas | Definition scope and every UserBadge mutation use session tenant; platform definitions are read-only | Global | Owner badge/definition DTOs | implemented |
| `GET /api/public/:slug/projects/:projectSlug/{timeline,releases}` | Yes | Public | Shared Zod slug/project params | Active tenant, published profile/project, and tenant-scoped children | Global | Public milestone/release allowlists; private notes omitted | implemented |
| `GET /api/public/:slug/badges`, `GET .../badges/:badgePublicId` | Yes | Public | Shared Zod slug/public ID | Active tenant and published profile; only active definitions, public awards, and non-revoked records | Global | Public badge DTO; no tenant/evidence note/revocation reason | implemented |
| `/api/owner/coding-profiles` CRUD | Yes | Verified session + active tenant; CSRF for writes | Shared provider/stat schemas | Tenant-scoped ID queries; one provider profile per workspace | Global | Owner DTO allowlists; provider internals hidden | implemented |
| `/api/owner/contributions` CRUD | Yes | Verified session + active tenant; CSRF for writes | Shared contribution schemas | Tenant-scoped ID queries | Global | Manual provenance server-assigned; imported records protected from edits | implemented |
| `POST /api/owner/integrations/github/sync`, `GET /api/owner/integrations/status` | Yes | Verified session + active tenant; CSRF for sync | Shared username schema | Session tenant only | Global + one/minute sync limiter | No tokens, ETags, or raw provider payloads | implemented |
| `GET /api/public/:slug/{github,coding-profiles,contributions}` | Yes | Public; requires published profile | Shared slug schema | Active tenant and tenant-scoped public records | Global | Public visibility and stats schema allowlists | implemented |
| Admin account management beyond bootstrap | No | Admin only, proposed | Missing | Missing | Missing | Missing | not implemented |
| Score, QR, resume, timeline, analytics, certificate-verification workflows | No | Mixed, proposed | Missing | Missing | Missing | Missing | not implemented |
| AI suggestions, collaboration, visitor feedback, reports, PDF export | No | Mixed or unspecified in blueprint | Missing | Missing | Missing | Missing | not implemented |
>>>>>>> 97570f04 (folio)

Resource list queries support pagination, search, status, and allowlisted sort keys. Project deletion removes its ID from same-tenant skill evidence references. Uploads are transcoded to WebP without preserving image metadata. The S3 adapter stores private objects and reads them through the gated API endpoint rather than exposing a public bucket URL.

`assertTenantIsolation(resource)` is run for every tenant-owned portfolio model; it proves cross-tenant read, update, delete, and list isolation through `tenantScoped`. Route tests also exercise owner requests using separate sessions and workspaces.

## Model inventory

| Model/data area | Exists? | `tenantId` present? | Indexes present? |
|---|---|---|---|
| User and role | Yes | No; identity/owner record | Unique lowercase email; unique sparse verification/reset token hashes; partial unique index for one initial superadmin |
| Tenant/workspace | Yes | N/A; tenant record | Unique owner ID and slug |
| Session | Yes | Nullable until workspace onboarding | Unique session hash; user/tenant indexes; expiry TTL and user/expiry indexes |
| Profile | Yes | Yes | Unique tenant; tenant + publish state |
| Project | Yes | Yes | Unique tenant + slug; tenant + publish/sort; tenant + status |
| Skill | Yes | Yes | Tenant + publish/category; tenant + status; also persists `lastPracticedAt` and `reviewAfterDays` |
| Achievement | Yes | Yes | Tenant + publish/visibility; tenant + type |
| CareerEntry (education, experience, learning) | Yes | Yes | Tenant + publish/kind/start date |
| Goal | Yes | Yes | Tenant + publish/horizon; tenant + status/target date; owner-only progress notes |
| ContactMessage | Yes | Yes | Tenant + status/created date; tenant + publish state |
| Asset | Yes | Yes | Unique key; unique tenant + key; tenant + publish state |
| DemoSeedManifest | Yes | Yes | Unique tenant + seed key |
| ProjectMilestone | Yes | Yes | Tenant + project + order; tenant + project + visibility/stage |
| ProjectRelease | Yes | Yes | Unique tenant + project + version; tenant + project + release date/version and visibility |
<<<<<<< HEAD
| BadgeDefinition | Yes; platform definitions use `tenantId: null` | Nullable for platform-wide definitions | Globally unique key; tenant + active |
| UserBadge | Yes | Yes | Unique tenant + definition (one award per badge); unique random public ID; tenant + visibility/revocation/issue date |
=======
| LearningActivity | Yes | Yes | Tenant + start time; tenant + type/start; tenant + completed/start; tenant + visibility/start |
| LearningMilestone | Yes | Yes | Tenant + status/start; tenant + visibility/start; tenant + completion date |
| BadgeDefinition | Yes; platform definitions use `tenantId: null` | Nullable for platform-wide definitions | Globally unique key; tenant + active |
| UserBadge | Yes | Yes | Unique tenant + definition (one award per badge); unique random public ID; tenant + visibility/revocation/issue date |
| CodingProfile | Yes | Yes | Unique tenant + provider; tenant + visibility/provider |
| ContributionRecord | Yes | Yes | Tenant + occurred date; tenant + visibility/date; partial unique external provider ID |
| IntegrationSync | Yes | Yes | Unique tenant + provider; TTL cache expiration |
>>>>>>> 97570f04 (folio)
| Tenant isolation fixture (tests only) | Yes | Yes | Test-only unique/indexed fixture fields |

Portfolio models use Mongoose timestamps. All public routes serialize whitelisted values; Mongoose documents, tenant IDs, owner IDs, internal hashes, and contact IP hashes are not returned directly.

## Security and migration risks

- Public registration is approved scope from the original blueprint. Signup always creates a regular user; the initial superadmin is bootstrapped once through the seed command.
- Session cookies are HttpOnly, SameSite=Lax, scoped to `/api`, Secure in production, and contain a random opaque token whose hash is stored in MongoDB. Unsafe requests validate the signed double-submit CSRF cookie/header.
- Passwords use bcrypt with cost 12. Verification/reset tokens are random, single-use, time-limited, and stored as hashes. Reset/change-password invalidates sessions.
- Authenticated tenant identity is taken from the server session, checked against the tenant owner and active status, and never accepted from client payloads. Owner reads/writes combine tenant ID and resource ID.
- Public content requires a published profile and published resource; achievements additionally require public visibility. Private contact messages and IP hashes remain owner-only.
- B-6 learning records are tenant-scoped. Learning activities and milestones default to private; public learning serializes only public records and allowlisted fields. The public learning serializers omit `notes`, `privateNotes`, linked skill/achievement IDs, and Goal progress notes. All-day activities retain local calendar dates using the stored IANA timezone; timed calendar bucketing uses the requested timezone.
- Verification status is limited to `owner_entered` or `evidence_provided`; a URL cannot produce an issuer-verified label.
- S3 production storage uses the AWS default credential chain. Keep the bucket private and grant the server role only the needed object operations. Public delivery is proxied through the API and checks active tenant/published references. S3 integration was not live-tested against a cloud account.
- Rate limiters use the process-local default store. Multi-instance deployments need a shared store and proxy/IP configuration review.
- B-5 automatic badge criteria count only published portfolio evidence and public certificates so hidden records do not become indirectly disclosed through a public badge. Award statuses are set server-side; automatic awards are idempotent on a unique tenant/definition index, and public endpoints exclude private or revoked awards.
- The seeded Open-Source Contributor badge is manual-only and requires reviewed evidence of an actual contribution; a repository URL by itself does not establish contributor status.
- Project releases have a unique tenant/project/version index. Existing duplicate releases must be reconciled before deploying the new index; milestone/release rows whose parent project is deleted are removed by the project deletion hook.
- Badge definitions are inserted idempotently by `npm run seed:badges`. Badge definition keys are globally unique, including platform-wide definitions; a colliding workspace key returns conflict. This phase does not write audit/revision records, so award/revoke operations do not require a multi-document transaction.
<<<<<<< HEAD
- Current `npm audit` and `npm audit --omit=dev` both report zero vulnerabilities after upgrading Vitest to 4.1.12 in the B-2 verification pass.
=======
- A prior B-2 verification record reported zero vulnerabilities from `npm audit` and `npm audit --omit=dev`; neither audit was run during this repair.
>>>>>>> 97570f04 (folio)
- Unique-index creation against legacy collections may fail if duplicate emails, slugs, owners, or privileged roles already exist. There is no migration runner or legacy data migration in this repository; back up and reconcile duplicates before deploying indexes to populated databases.
- The project slug and profile unique indexes are new. Existing documents must be backfilled with valid per-tenant slugs and at most one profile before deploying to a populated database.
- Demo seed/cleanup is restricted to a `demo-test-*` workspace in non-production. Cleanup deletes only IDs from the exact per-tenant manifest, but operators should still verify the selected slug before running it.
- SMTP has not been exercised against a real mail provider. Do not enable development token-link logging in production.
- B-7 uses fixed official GitHub, GitLab, and Codeforces API hosts. LeetCode, HackerRank, and CodeChef remain manual-only; no scraping is performed. GitHub tokens are server-side only and optional. Provider cache data is TTL-retained for 30 days to preserve stale fallback, with six-hour refresh intervals.
- Provider sync uses process-local rate limiting. Multi-instance deployments should move rate-limit state to a shared store and consider distributed sync coordination to avoid duplicate upstream requests.
- No full deployment/security audit has been completed.

## Backend prompt phase map and evidence status

The backend prompt numbering maps to phases by subtracting one: B-1 = Phase 0 through B-17 = Phase 16. Historical verification records below this map are retained as history; unless explicitly identified as run during this repair, their commands/results are not current verification for this checkout.

<<<<<<< HEAD
| Phase | Backend scope | Current state |
|---:|---|---|
| 0 | Repository audit, baseline, API/model inventory | Verified |
| 1 | Express/TypeScript foundation, configuration, middleware, health/readiness, CI | Verified |
| 2 | User/Tenant/Session models, authentication, verification, workspace onboarding, tenant isolation | Verified |
| 3 | Profile, projects, skills, achievements, career, goals, owner CMS, uploads, public APIs, contact inbox | Verified |
| 4 | B-5 project timelines/releases and criteria-based badges; admin account management beyond initial bootstrap remains future scope | Verified |
| 5 | Frontend profile/dashboard workflows | Not started |
| 6 | Frontend education management | Not started |
| 7 | Frontend project management | Not started |
| 8 | Frontend professional links | Not started |
| 9 | PDF uploads and frontend asset workflow | Not started |
| 10 | Frontend public portfolio and publishing UI | Not started |
| 11 | Three-language interface/content support | Not started |
| 12 | Portfolio score, QR, resume, timeline, analytics | Not started |
| 13 | Certificate verification policy and integration | Not started |
| 14 | AI suggestion routes and provider configuration | Not started |
| 15 | Collaboration, feedback, reports, PDF export; confirmed future additions | Not started |
| 16 | Security review, migration planning, deployment, full verification | Not started |
=======
| Phase | Backend prompt | Scope | Current evidence status |
|---:|---|---|---|
| 0 | B-1 | Initial repository audit | Prior audit record retained; phase-map documentation correction checked during this repair |
| 1 | B-2 | Backend foundation | Implemented; prior test claims are historical and not re-run during this repair |
| 2 | B-3 | Authentication, workspace, tenant isolation | Implemented; prior test claims are historical and not re-run during this repair |
| 3 | B-4 | Core portfolio and CMS | Implemented; prior test claims are historical and not re-run during this repair |
| 4 | B-5 | Timelines, releases, badges | Implemented; approved Option A release ordering documented; B-5 suite not re-run during this repair |
| 5 | B-6 | Learning system | Implemented; targeted tests and applicable checks run during this repair; full suite skipped for database-safety reasons |
| 6 | B-7 | GitHub, coding profiles, open source | Existing implementation preserved; historical test claims are not re-run during this repair |
| 7 | B-8 | Backend prompt Phase 7 | Not assessed in this repair |
| 8 | B-9 | Backend prompt Phase 8 | Not assessed in this repair |
| 9 | B-10 | Backend prompt Phase 9 | Not assessed in this repair |
| 10 | B-11 | Backend prompt Phase 10 | Not assessed in this repair |
| 11 | B-12 | Backend prompt Phase 11 | Not assessed in this repair |
| 12 | B-13 | Backend prompt Phase 12 | Not assessed in this repair |
| 13 | B-14 | Backend prompt Phase 13 | Not assessed in this repair |
| 14 | B-15 | Backend prompt Phase 14 | Not assessed in this repair |
| 15 | B-16 | Backend prompt Phase 15 | Not assessed in this repair |
| 16 | B-17 | Backend prompt Phase 16 | Not assessed in this repair |
>>>>>>> 97570f04 (folio)

## Historical Phase 3 verification claims (not re-run during this repair)

Environment: Node `v26.8.2`, npm `11.19.1`; MongoDB was already available at `127.0.0.1:27017`. The test suite uses a process-specific database. The shared MongoDB service was not stopped.

| Check | Exact command | Result |
|---|---|---|
| Install | `npm ci --no-audit --no-fund` | Exit 0; 339 packages restored. npm warned that the locked ESLint version is deprecated and that esbuild's install script is not approved by the local install-script policy. |
| Lint | `npm run lint` | Passed; exit 0. |
| Typecheck | `npm run typecheck` | Passed; exit 0. |
| Tests | `npm test` | Passed; 3 files and 23 tests. Includes CRUD, tenant isolation for all portfolio models, public filtering/privacy, upload validation, contact rate limiting, production asset-origin validation, async-handler forwarding, and publish/unpublish behavior. |
| Build | `npm run build` | Passed; exit 0. |
| Production dependency audit | `npm audit --omit=dev` | Passed; 0 production dependency vulnerabilities reported. |
<<<<<<< HEAD
| Full dependency audit | `npm audit` | Historical Phase 3 run reported 3 development dependency findings in Vitest 3.2.7. Remediated by the later upgrade to Vitest 4.1.12; the current full audit reports 0 vulnerabilities. |
| DEMO seed/cleanup | `npm run seed:demo`; `npm run seed:demo:clear` against a uniquely named local database | Passed; created DEMO draft records, removed manifest-owned records, preserved a separately inserted project, then dropped only the isolated test database. |
| Publish/unpublish flow | `npx vitest run server/src/tests/portfolio.test.ts` | Passed; 1 file and 4 tests. The full `npm test` suite also passed. |

## B-5 verification record

The user confirmed that release ordering remains chronological because the schema requires newest-first by release date then version. Milestones support manual reorder; releases intentionally do not have a manual reorder operation.
=======
| Full dependency audit | `npm audit` | Historical Phase 3 run reported 3 development dependency findings in Vitest 3.2.7. A later historical B-2 record reported the upgrade to Vitest 4.1.12 and zero findings; no audit was run during this repair. |
| DEMO seed/cleanup | `npm run seed:demo`; `npm run seed:demo:clear` against a uniquely named local database | Passed; created DEMO draft records, removed manifest-owned records, preserved a separately inserted project, then dropped only the isolated test database. |
| Publish/unpublish flow | `npx vitest run server/src/tests/portfolio.test.ts` | Passed; 1 file and 4 tests. The full `npm test` suite also passed. |

## Historical B-5 verification claims (not re-run during this repair)

The approved B-5 deviation is Option A: releases sort automatically newest-first by release date then version. Milestones support manual reorder; releases intentionally do not have a manual reorder operation. The following test results are historical and were not reproduced during this repair.
>>>>>>> 97570f04 (folio)

| Check | Exact command | Result |
|---|---|---|
| B-5 integration | `npx vitest run server/src/tests/timeline-badges.test.ts` | Passed; 1 file, 6 tests for date/stage and completion validation, release conflicts/order, public privacy/revocation, automatic-award idempotency, seeded definitions, and tenant isolation. |
| Full tests | `npm test` | Passed; 8 files and 58 tests. |
| Lint | `npm run lint` | Exit 0. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Build | `npm run build` | Exit 0. |
| OpenAPI syntax | Node.js `js-yaml` parse of `docs/openapi.yaml` | Parsed successfully; OpenAPI 3.1.0, 46 paths. |
| Badge seed | `npm run seed:badges` twice against isolated database `qm-portfolio-b5-seed-final-20261126` | Both runs exited 0; count remained six platform definitions, and Open-Source Contributor has no automatic rule; isolated database was dropped afterward. |
| Full dependency audit | `npm audit` | Exit 0; 0 vulnerabilities. |
| Production dependency audit | `npm audit --omit=dev` | Exit 0; 0 vulnerabilities. |

<<<<<<< HEAD
=======
## B-1 to B-6 repair verification record

| Check | Exact command | Result |
|---|---|---|
| B-6 focused suite | Preflight confirmed the generated database was absent; `npx vitest run server/src/tests/learning.test.ts` with `LEARNING_TEST_DB_NAME=qm-learning-repair-08ecb67bdfd3` | Passed; 1 file, 6 tests. Covers CRUD, filters, validation, skill status, timezone/DST/all-day calendar behavior, a mid-week month start, public privacy, and tenant isolation. The isolated database was left in place; no database or collection was dropped. |
| Lint | `npm run lint` | Passed; exit 0. |
| Typecheck | `npm run typecheck` | Passed; exit 0. |
| Build | `npm run build` | Passed; exit 0. Generated `dist/` output was left in place. |
| OpenAPI | Node.js `js-yaml` parse, local `$ref` resolution, and required B-6 path checks | Parsed OpenAPI 3.1.0; 62 paths; all 348 local references and all 7 B-6 paths resolved. |
| Diff whitespace | `git diff --check` | Passed; exit 0. Git reported line-ending conversion warnings for existing working-copy files. |
| Full suite | `npm test` | Skipped. Vitest includes all `server/src/tests/**/*.test.ts`; database-backed suites use process-ID-based names and call `deleteMany` in `afterEach`. A read-only MongoDB inventory found 159 existing process-scoped portfolio test databases, so isolation of all names assigned to a full-suite run could not be established safely. |

>>>>>>> 97570f04 (folio)
## Local commands

From the repository root in PowerShell, with MongoDB running:

```powershell
Copy-Item .env.example .env
# Set SESSION_SECRET to a random value of at least 32 characters.
npm ci
npm run dev
```

The default API port is 3000. In another terminal:

```powershell
curl.exe http://localhost:3000/api/health
curl.exe http://localhost:3000/api/ready
```

For initial admin bootstrap, set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `.env`, then run `npm run seed:admin` once.

## Confirmed scope additions beyond the blueprint

Confirmed by the user for future planning on 2026-11-26; not implemented or specified as API contracts:

- Public pages for badges and coding profiles, plus a canonical passport URL.
- Dashboard pages for messages, settings, and audit logs.
