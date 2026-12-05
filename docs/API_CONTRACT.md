# Backend API contract

The full machine-readable contract, including all request and response schemas, is [openapi.yaml](./openapi.yaml). Base URL for local development: `http://localhost:3000`. JSON endpoints use the standard success/error envelope below. Unsafe requests (`POST`, `PUT`, `PATCH`, `DELETE`) require a CSRF cookie and matching `x-csrf-token` header.

## B-2 system endpoints

| Method and path | Request | Success | Not-ready response |
|---|---|---|---|
| `GET /api/health` | No body | `200` with `{"success":true,"data":{"status":"ok"}}` | N/A (liveness does not check MongoDB) |
| `GET /api/ready` | No body | `200` with `{"success":true,"data":{"status":"ready"}}` when MongoDB is connected | `503` with `{"success":false,"error":{"code":"INTERNAL","message":"Service not ready"}}` |

The readiness response intentionally does not expose MongoDB connection details. Both routes are implemented in `server/src/app.ts`; Supertest coverage is in `server/src/tests/app.test.ts`.

## Common JSON envelopes

Successful responses:

```json
{
  "success": true,
  "data": {}
}
```

Paginated list responses additionally include `meta`:

```json
{
  "success": true,
  "data": [],
  "meta": { "page": 1, "limit": 20, "total": 0, "pages": 0 }
}
```

Errors use stable codes and validation errors can include field errors:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "fields": { "email": ["Invalid email address"] }
  }
}
```

Other error codes are `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, and `INTERNAL`. Production errors do not include stack traces.

## Endpoint and method index

| Group | Methods and paths |
|---|---|
| System | `GET /api/health`; `GET /api/ready` |
| CSRF | `GET /api/auth/csrf` |
| Authentication | `POST /api/auth/register`, `/verify-email`, `/resend-verification`, `/login`, `/logout`, `/forgot-password`, `/reset-password`, `/change-password`; `GET /api/auth/me` |
| Workspace onboarding | `GET /api/onboarding/slug-available?slug=...`; `POST /api/onboarding/workspace` |
| Owner summary | `GET /api/owner/overview` |
| Owner profile | `GET, PUT /api/owner/profile`; `PATCH /api/owner/profile/publish` |
| Owner portfolio resources | For `projects`, `skills`, `achievements`, `career`, and `goals`: `GET, POST /api/owner/{resource}`; `GET, PATCH, DELETE /api/owner/{resource}/:id`; `PATCH /api/owner/{resource}/:id/publish` |
| Owner utilities | `PATCH /api/owner/projects/reorder`; `GET /api/owner/messages`; `PATCH, DELETE /api/owner/messages/:id`; `POST /api/owner/uploads/image` |
| Owner coding integrations | `GET, POST /api/owner/coding-profiles`; `GET, PATCH, DELETE /api/owner/coding-profiles/:id`; `GET, POST /api/owner/contributions`; `GET, PATCH, DELETE /api/owner/contributions/:id`; `POST /api/owner/integrations/github/sync`; `GET /api/owner/integrations/status` |
| Public coding integrations | `GET /api/public/:slug/github`; `GET /api/public/:slug/coding-profiles`; `GET /api/public/:slug/contributions` |
| Public portfolio | `GET /api/public/:slug/profile`, `/projects`, `/projects/:projectSlug`, `/skills`, `/achievements`, `/career`, `/goals`; `GET /api/public/assets/:key`; `POST /api/public/:slug/contact` |

## Request and response examples

Registration uses `POST /api/auth/register`:

```json
{
  "email": "developer@example.com",
  "password": "a-unique-password-of-12-chars"
}
```

It responds `202` with a generic message, regardless of account eligibility:

```json
{
  "success": true,
  "data": {
    "message": "If the address can be registered, verification instructions will be sent."
  }
}
```

Workspace creation uses `POST /api/onboarding/workspace`:

```json
{
  "slug": "developer-portfolio",
  "displayName": "Developer Portfolio"
}
```

The success response is `200`, with `data` containing `id`, `ownerId`, `slug`, `displayName`, and `status`. The server derives `ownerId` from the session; clients must not submit an owner or tenant identity.

Login uses `POST /api/auth/login` with `{ "email": "...", "password": "..." }`. Its `200` response has `data.user` (`id`, `email`, `role`, `isVerified`, `createdAt`) and `data.tenant` (the workspace DTO or `null`); the session is set as an HttpOnly cookie. The complete resource-specific JSON schemas and responses are in [openapi.yaml](./openapi.yaml).

## B-7 coding profiles and provider integrations

Owner endpoints require the authenticated, verified session and active workspace. Send the session cookie on reads; unsafe requests also require the CSRF cookie and matching `x-csrf-token` header. The API does not accept tenant IDs, `statsSource`, contribution provenance, or verification flags from the client. A profile is unique per provider within a workspace.

Create a profile with `POST /api/owner/coding-profiles`:

```json
{
  "provider": "leetcode",
  "username": "learner",
  "profileUrl": "https://leetcode.com/u/learner/",
  "publicStats": { "rating": 1700, "rank": "Guardian" },
  "visibility": "public"
}
```

The `201` response is a whitelisted owner DTO, including server-assigned provenance:

```json
{
  "success": true,
  "data": {
    "id": "64b000000000000000000001",
    "provider": "leetcode",
    "username": "learner",
    "profileUrl": "https://leetcode.com/u/learner/",
    "publicStats": { "rating": 1700, "rank": "Guardian" },
    "statsSource": "manual",
    "lastSyncedAt": null,
    "syncStatus": "disabled",
    "visibility": "public"
  }
}
```

`GET /api/owner/coding-profiles` lists profiles. `GET`, `PATCH`, and `DELETE /api/owner/coding-profiles/:id` read, update, and remove one profile. `PATCH /api/owner/coding-profiles/:id` accepts a non-empty subset of the create fields. GitHub, GitLab, and Codeforces statistics are sourced from official APIs; non-empty owner-supplied `publicStats` for these providers returns `400 VALIDATION_ERROR`. LeetCode, HackerRank, CodeChef, and other manually maintained profiles may include stats and public DTOs label them **Manually entered, not verified**. A second profile for the same provider returns `409 CONFLICT`.

Contribution records use the parallel collection routes: `GET, POST /api/owner/contributions` and `GET, PATCH, DELETE /api/owner/contributions/:id`. The server sets newly submitted records to `sourceAttribution: "owner_entered"` and `sourceVerified: false`. Provider-imported records cannot have their content changed by the owner; visibility changes remain permitted.

Call `POST /api/owner/integrations/github/sync` with `{"username":"octocat"}` to refresh GitHub stats. It is limited to one call per minute and responds with the stats, `contributionGraph` status, `stale`, `lastSyncedAt`, and a safe error code when applicable. `GET /api/owner/integrations/status` returns sanitized provider sync status. GitHub tokens are server-side only; without `GITHUB_TOKEN`, REST-backed data still works and the contribution graph reports `not_configured`.

Public endpoints are `GET /api/public/:slug/github`, `/coding-profiles`, and `/contributions`; replace `:slug` with the workspace slug. They require an active workspace and published portfolio, and include only public profiles/contributions. Provider DTOs are whitelisted and do not include cache payloads, tenant IDs, or credentials. GitLab and Codeforces use official APIs; no unofficial endpoint or scraping is used for other providers. Provider data is cached for six hours and stale cached stats are returned on rate limits or transient failures.

Common failure responses:

```json
{ "success": false, "error": { "code": "UNAUTHENTICATED", "message": "Authentication required" } }
```

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "fields": { "publicStats": ["Stats for this provider are fetched from its official API"] }
  }
}
```

Profile duplicates return `409 CONFLICT`; missing or cross-tenant resource IDs return `404 NOT_FOUND`; the sync limiter returns `429 RATE_LIMITED`. If a provider has no usable cache and is temporarily unavailable, sync returns `503` with a generic `INTERNAL` error, not the upstream body. Full schemas and response definitions are in [openapi.yaml](./openapi.yaml).

## B-11 private job and interview tracker

Every tracker route is under `/api/owner` and requires the authenticated, verified session, an active workspace, and the CSRF double-submit header on writes. `GET /api/owner/job-applications` accepts `status`, `priority`, `source`, `q`, `from`, `to`, `archived`, `page`, and `limit`. `from` and `to` are offset-bearing ISO 8601 date-times and `from` cannot be later than `to`.

The owner routes are:

- Applications: `GET, POST /api/owner/job-applications`; `GET, PATCH, DELETE /api/owner/job-applications/:id`; `PATCH /:id/status`; `POST /:id/reopen`; `POST /:id/archive`; `GET /:id/status-history`.
- Child resources: for each of `interviews`, `offers`, and `reminders`, `GET, POST /api/owner/job-applications/:id/:resource`; `PATCH, DELETE /api/owner/job-applications/:id/:resource/:recordId`.
- Dashboard/export: `GET /api/owner/job-applications/summary`, `/upcoming`, and `/export.csv`. CSV notes are excluded unless `includeNotes=true`.

Create applications with `POST /api/owner/job-applications`:

```json
{
  "company": "Example Corp",
  "roleTitle": "Backend Engineer",
  "source": "company_site",
  "status": "applied",
  "appliedAt": "2026-12-05T10:00:00Z",
  "priority": "high",
  "privateNotes": "Owner-only notes"
}
```

Only `saved`, `preparing`, `applied`, or `withdrawn` are valid initial states. Every non-`saved` creation records a status event from `saved`. Subsequent status changes are checked against the B-11 transition table; moving to `applied` requires `appliedAt`. `rejected` and `withdrawn` can return to `saved` only through the explicit `POST /:id/reopen` action. Invalid transitions return `422 VALIDATION_ERROR` and state the allowed next statuses.

Interview requests include `scheduledAt` as an ISO date-time with offset and an IANA `timezone` (for example `Asia/Kolkata`). The instant is stored as a UTC date and the timezone identifier is retained. Interview update requests enforce the same timezone validation. Interview preparation lists are limited to 30 entries.

Owner DTOs include private notes and compensation because these routes are private. The tracker is not mounted under `/api/public`; no tracker fields are included in public, recruiter, or passport serializers. Child operations require both the parent application and child record to match the active tenant.

CSV responses are `text/csv`. Cells starting with `=`, `+`, `-`, or `@` are prefixed with an apostrophe and quoted/escaped before returning the file. `includeNotes` defaults to false.

Common errors:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid transition from saved. Allowed: preparing, applied, withdrawn"
  }
}
```

Missing/expired sessions return `401 UNAUTHENTICATED`; malformed fields return `400 VALIDATION_ERROR`; inaccessible tenant records return `404 NOT_FOUND`. No tracker endpoint sends employer messages or submits job applications.

## Run locally

From the repository root in PowerShell, with MongoDB running:

```powershell
Copy-Item .env.example .env
# Set SESSION_SECRET to a random value of at least 32 characters.
npm ci
npm run dev
```

The server validates its environment, connects MongoDB, and listens on `PORT` (default `3000`). Verify it with:

```powershell
curl.exe --fail-with-body http://localhost:3000/api/health
curl.exe --fail-with-body http://localhost:3000/api/ready
```

Readiness returns HTTP 503 until MongoDB is connected. Build and start the compiled server with `npm run build` followed by `npm start`.
