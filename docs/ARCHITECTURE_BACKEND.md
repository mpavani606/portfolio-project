# Backend Architecture and Implementation Audit

Updated: 2026-12-05
Scope: B-1 Phase 0 repository audit.

## Audit outcome

The checkout is not currently compilable or runnable because unresolved merge conflict markers remain in source and test files:

- `server/src/models/index.ts`
- `server/src/modules/portfolio/serializers.ts`
- `server/src/routes/owner.routes.ts`
- `server/src/tests/timeline-badges.test.ts`

Resolving these conflicts is the first repair step before B-2 or later phase implementation can be verified.

## Runtime layout

```text
server/src/
  app.ts                         Express app, middleware, route mounts
  server.ts                      database connection, listener, scheduler, shutdown
  config/                        environment and MongoDB configuration
  middleware/                    auth, CSRF, validation, uploads, rate limits, errors
  models/                        Mongoose models and model exports
  modules/                       auth, portfolio, assets, badges, learning, integrations
  routes/                        auth, owner, public, admin and module route groups
  seed/                          admin, demo and platform badge seeds
  tests/                         Vitest and Supertest suites
  types/                        Express request augmentation
  utils/                         API errors, responses, cookies, logging, tenant scope
shared/                          Zod contracts and shared TypeScript types
docs/                            blueprint, API contract and OpenAPI
```

The Express app is separated from the listener. Environment validation is in `server/src/config/env.ts`; MongoDB readiness and connection lifecycle are in `server/src/config/database.ts`.

## Validation commands

| Command | 2026-12-05 result |
|---|---|
| `npm ci --no-audit --no-fund` | Passed; 362 packages added. npm reported the ESLint 9.39.5 deprecation and one esbuild install-script approval warning. |
| `npm run lint` | Failed: merge conflict markers in source/tests plus one `_mimeType` unused-variable lint error in `server/src/modules/assets/storage.ts`. |
| `npm run typecheck` | Failed: merge conflict markers in `models/index.ts`, portfolio serializers, owner routes and timeline-badge tests. |
| `npm test` | Failed before tests ran: 11 suites failed transform because `owner.routes.ts` and `timeline-badges.test.ts` contain merge conflict markers. |
| `npm run build` | Failed: merge conflict markers in the same TypeScript source/test files. |

No command marked as passed has been reinterpreted or reconstructed. Historical pass records elsewhere in the repository are not evidence for this checkout.

## API inventory

| Route group | Exists? | Auth | Validation | Ownership | Rate limit | DTO whitelist | Verdict |
|---|---|---|---|---|---|---|---|
| `GET /api/health`, `GET /api/ready` | Yes | Public | Health has no input | N/A | Global | Fixed | Partial until source conflicts are resolved |
| `/api/auth/*`, `/api/onboarding/*` | Yes | Public/session as appropriate | Shared Zod schemas | Session-derived user/tenant | Global and auth limiters | User/tenant allowlists | Partial |
| `/api/owner/overview`, `/api/owner/profile` | Yes | Verified + tenant | Shared Zod | Tenant from session | Global | Explicit owner DTO | Partial |
| `/api/owner/projects`, `/skills`, `/achievements`, `/career`, `/goals`, `/messages` | Yes | Verified + tenant | Shared Zod | Tenant-scoped queries | Global | Resource DTO | Partial |
| `/api/owner/uploads/image` | Yes | Verified + tenant + CSRF | Multipart/MIME/magic/size | Session tenant | Global | Key/URL/dimensions/asset ID | Partial |
| `/api/public/:slug/profile`, `/projects`, `/skills`, `/achievements`, `/career`, `/goals`, `/contact` | Yes | Public | Shared Zod; contact honeypot | Active tenant and published records | Global/contact limit | Public allowlists | Partial |
| `/api/owner/projects/:projectId/milestones`, `/releases` | Yes | Verified + tenant | Timeline/release Zod | Tenant + parent project | Global | Owner DTO | Partial |
| `/api/owner/badges/*`, `/api/public/:slug/badges/*` | Yes | Owner/public | Badge Zod | Tenant/active definition/award scope | Global | Badge allowlists | Partial |
| `/api/owner/learning-*`, `/api/owner/skills/:id/status` | Yes | Verified + tenant | Learning/timezone Zod | Tenant-scoped | Global | Owner DTO | Partial |
| `/api/public/:slug/learning` | Yes | Public | Slug/time input | Published portfolio + tenant | Global | Public summary only | Partial |
| `/api/owner/coding-profiles`, `/contributions`, `/integrations/github/sync` | Yes | Verified + tenant | Shared Zod | Tenant-scoped | Global/sync limit | Provider data allowlists | Partial |
| `/api/public/:slug/{github,coding-profiles,contributions}` | Yes | Public | Shared Zod | Active tenant/published portfolio | Global | Public allowlists | Partial |
| `/api/owner/resumes`, `/articles`, `/testimonials`, `/guestbook` | Yes | Verified + tenant | Shared Zod/multipart | Tenant-scoped | Global | Content allowlists | Partial |
| `/api/public/:slug/{articles,testimonials,guestbook,resumes}` | Yes | Public | Shared Zod | Active tenant/published content | Global/challenge limits | Public allowlists | Partial |
| `/api/owner/passport`, `/credentials` | Yes | Verified + tenant | Shared Zod | Tenant-scoped | Global | Passport/credential DTO | Partial |
| `/api/public/:slug/passport`, `/credentials` | Yes | Public | Shared Zod | Active tenant/published content | Global/public lookup limit | Public allowlists | Partial |
| `/api/owner/recruiter-profile`, `/career-assessments`, `/recommendations` | Yes | Verified + tenant | Shared Zod | Tenant-scoped | Global | Owner DTO | Partial |
| `/api/public/:slug/recruiter` | Yes | Public | Shared Zod | Active tenant/published resources | Public lookup limit | Recruiter allowlist | Partial |
| `/api/owner/job-applications/*` | Yes | Verified + tenant | Shared Zod | Tenant + application/record scope | Global | Job tracker DTO | Partial |
| `/api/admin/credentials/*` | Yes | Superadmin | Shared Zod | Platform authorization | Global | Verification DTO | Partial |

Blueprint areas not implemented in the route inventory include administrator account provisioning beyond bootstrap, portfolio score, resume builder, visitor analytics, additional themes, AI suggestions, team collaboration, visitor feedback, admin reports and PDF export.

## Model inventory

| Model/data area | Exists? | tenantId | Indexes/verdict |
|---|---|---|---|
| User | Yes | No, as identity record | Unique email/token indexes |
| Tenant | Yes | N/A | Unique owner/slug |
| Session | Yes | Yes, nullable until onboarding | Session hash and expiry TTL |
| Profile | Yes | Yes | Tenant and publish indexes |
| Project | Yes | Yes | Tenant/slug and tenant/filter indexes |
| Skill | Yes | Yes | Tenant/category/status indexes |
| Achievement | Yes | Yes | Tenant/type/visibility/publish indexes |
| CareerEntry | Yes | Yes | Tenant/kind/date indexes |
| Goal | Yes | Yes | Tenant/horizon/status indexes |
| ContactMessage | Yes | Yes | Tenant/status/date indexes |
| Asset | Yes | Yes | Tenant/key indexes |
| ProjectMilestone/Release | Yes | Yes | Tenant/project/order and unique tenant/project/version |
| BadgeDefinition/UserBadge | Yes | Badge is null for platform | Unique key/public ID and tenant award indexes |
| LearningActivity/Milestone/Settings | Yes | Yes | Tenant/time/type/visibility/status indexes |
| CodingProfile/Contribution/ProviderCache | Yes | Yes | Tenant/provider and cache indexes |
| Resume/Article/Testimonial/Guestbook | Yes | Yes | Tenant/content/filter indexes |
| Passport/Credential | Yes | Yes | Tenant/public ID/indexes |
| RecruiterProfile/Assessment/Recommendation | Yes | Yes | Tenant/resource indexes |
| JobApplication/StatusEvent/Interview/Offer/Reminder | Yes | Yes | Tenant/application/filter indexes |

## Security and migration risks

- Source merge conflicts must be resolved before any other verification.
- `npm run lint` has an independent unused `_mimeType` variable in the local/S3 storage module.
- Public DTOs must be rechecked after conflict resolution to ensure no internal fields can leak.
- Every later route group must retain session-derived tenant scope and `assertTenantIsolation`.
- Existing historical verification claims may predate the merge conflict state and must not be reused as current evidence.
- Database migrations and index changes need a targeted plan before production deployment.

## Incremental plan

1. Phase 0: resolve merge conflicts and rerun install, lint, typecheck, tests and build.
2. Phase 1: reverify foundation and live health/readiness behavior.
3. Phase 2: reverify auth and tenant isolation.
4. Phase 3: reverify portfolio CMS and uploads.
5. Continue backend prompts B-5 through B-17 in order, with no later phase implementation before current verification.

## Confirmed additions beyond the original blueprint

The repository also treats these as requested future scope:

- Public badge pages.
- Public coding-profile pages.
- Canonical public passport URL.
- Dashboard messages.
- Dashboard settings.
- Dashboard audit logs.

These additions require explicit user confirmation before implementation scope is finalized.

## Local server commands

```powershell
Copy-Item .env.example .env
npm ci
npm run dev
```

Set `MONGODB_URI`, `CLIENT_ORIGIN` and `SESSION_SECRET` in `.env`. The default API port is `3000`; health is `GET /api/health` and readiness is `GET /api/ready`.
