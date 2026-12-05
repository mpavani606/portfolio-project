# QM Portfolio --- Implementation Status

This status maps the backend prompts to phases consistently: B-1 = Phase 0 through B-17 = Phase 16. Historical verification records are retained below for traceability, but do not establish results for this checkout. Only the section titled **Current repair verification record** records commands actually run during the current repair. A phase is not labelled Verified unless its relevant verification was run successfully during this repair.

<<<<<<< HEAD
| Phase | Backend | Frontend | Evidence / scope |
|---:|---|---|---|
| 0 | Verified | Not started | Backend repository audit documented; npm checks recorded. |
| 1 | Verified | Not started | B-2 independently rechecked against `01_BACKEND_PROMPTS.md`; full suite passes on patched Vitest 4.1.12, live health/readiness/validation probes pass, and npm audit reports 0 vulnerabilities. |
| 2 | Verified | Not started | User, Tenant, and Session models; public registration with verification; workspace onboarding; tenant isolation. Public signup scope approved and blueprint updated. |
| 3 | Verified | Not started | Profile, projects, skills, achievements, career, goals, owner CMS, uploads, publish controls, public APIs, contact inbox, and DEMO seed/cleanup. |
| 4 | Verified | Not started | B-5 project lifecycle timelines, chronological releases, badges, public badge verification, and tenant isolation. Manual release ordering is intentionally omitted per the fixed releaseDate/version ordering rule; milestones are reorderable. Admin account management remains future scope. |
| 5 | Not started | Not started | Frontend profile management and dashboard. |
| 6 | Not started | Not started | Frontend education management (backend uses CareerEntry with kind `education`). |
| 7 | Not started | Not started | Frontend project management. |
| 8 | Not started | Not started | Frontend professional-link management. |
| 9 | Not started | Not started | PDF upload workflow; backend image upload is implemented in Phase 3. |
| 10 | Not started | Not started | Frontend public portfolio and publishing controls; confirmed badge/coding-profile pages and canonical passport URL are future scope. |
| 11 | Not started | Not started | Three-language interface/content support. |
| 12 | Not started | Not started | Release 2 portfolio enhancements. |
| 13 | Not started | Not started | Certificate verification. |
| 14 | Not started | Not started | Release 3 AI suggestions. |
| 15 | Not started | Not started | Collaboration, feedback, reports, PDF export; confirmed dashboard messages, settings, and audit logs are future scope. |
| 16 | Not started | Not started | Security, migration, deployment, full verification. |
=======
| Phase | Backend prompt | Backend status in this repair |
|---:|---|---|
| 0 | B-1: Initial repository audit | Prior audit record retained; phase-map documentation correction checked during this repair |
| 1 | B-2: Backend foundation | Implemented; prior verification claims are historical and not re-run during this repair |
| 2 | B-3: Authentication, workspace, tenant isolation | Implemented; prior verification claims are historical and not re-run during this repair |
| 3 | B-4: Core portfolio and CMS | Implemented; prior verification claims are historical and not re-run during this repair |
| 4 | B-5: Timelines, releases and badges | Implemented; approved Option A documented; B-5 tests not re-run during this repair |
| 5 | B-6: Learning system | In progress: completing the F-6 backend handover review, closing any missing timezone or learning API requirements, and rerunning isolated B-6 verification. Do not treat historical test evidence as final for this pass. |
| 6 | B-7: GitHub, coding profiles and open source | Verified; targeted coding-profile/provider tests passed in this repair |
| 7 | B-8: Resume, blog, testimonials and guestbook | Implemented; focused suite passed 7/7, typecheck and scoped lint passed. Real MongoDB transaction commit remains unverified because the configured test server is standalone; the test exercised the transaction callback and invariant with a callback mock. |
| 8 | B-9: Developer passport and credential verification | Implemented; focused tests passed 6/6, typecheck and B-9 scoped lint passed. Passport profile location now respects `publicFields.location`. |
| 9 | B-10: Recruiter mode and career readiness | Implemented; targeted tests, typecheck, scoped lint, and OpenAPI validation recorded below. |
| 10 | B-11: Backend prompt Phase 10 | Not assessed in this repair |
| 11 | B-12: Backend prompt Phase 11 | Not assessed in this repair |
| 12 | B-13: Backend prompt Phase 12 | Not assessed in this repair |
| 13 | B-14: Backend prompt Phase 13 | Not assessed in this repair |
| 14 | B-15: Backend prompt Phase 14 | Not assessed in this repair |
| 15 | B-16: Backend prompt Phase 15 | Not assessed in this repair |
| 16 | B-17: Backend prompt Phase 16 | Not assessed in this repair |
>>>>>>> 97570f04 (folio)

Historical phase records below document earlier reported work and test outcomes only. They are not current verification for this checkout.

## Historical Phase 1 verification claims (not re-run in this repair)

| Check | Command | Result |
|---|---|---|
| Install | `npm ci --no-audit --no-fund` | Exit 0; 335 packages installed from the updated lockfile. npm warned that ESLint 9.39.5 is deprecated and esbuild's install script is not approved by the local install-script policy. |
| Lint | `npm run lint` | Passed; exit 0. |
| Typecheck | `npm run typecheck` | Passed; exit 0. |
| Test | `npm test` | Passed; 6 files and 46 tests on Vitest 4.1.12. |
| Build | `npm run build` | Passed; exit 0. |
| Live smoke | One-shot `node --import tsx --input-type=module` server on port 43128 | `/api/health` and connected `/api/ready` returned HTTP 200; invalid registration returned HTTP 400 `VALIDATION_ERROR` with field errors; after disconnecting Mongoose, `/api/ready` returned HTTP 503 with a generic error and no database details. |

Supertest also verifies the not-ready response and invalid-environment failure. The already-running shared MongoDB service was not stopped; the live check disconnected the app's Mongoose connection. See [ARCHITECTURE_BACKEND.md](ARCHITECTURE_BACKEND.md) for exact commands, route/model inventory, and confirmed scope additions.

## Historical B-2 completion record (Phase 1; not current verification)

**Historical status claim: verified in a prior work session; not re-verified in this repair.** The previous record states that B-2 requirements were checked and describes the app entry points, system endpoints, middleware, environment validation, response/error contracts, CSRF hook, root scripts, CI, and Supertest coverage. The historical claim does not establish that its checks pass in this checkout now.

| Method and route | Request | Response previously reported |
|---|---|---|
| `GET /api/health` | No body | HTTP 200: `{"success":true,"data":{"status":"ok"}}` |
| `GET /api/ready` | No body | HTTP 200 with `{"success":true,"data":{"status":"ready"}}` when MongoDB is connected. |
| `GET /api/ready` (MongoDB disconnected) | No body | HTTP 503: `{"success":false,"error":{"code":"INTERNAL","message":"Service not ready"}}`; no connection detail is included. |

The endpoint/method inventory, request/response envelopes and examples are in [API_CONTRACT.md](API_CONTRACT.md); complete request and response schemas are in [openapi.yaml](openapi.yaml).

| Check | Exact command | Result |
|---|---|---|
| Install | `npm ci --no-audit --no-fund` | Exit 0; 335 packages restored from lockfile. |
| Lint | `npm run lint` | Exit 0. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Full tests | `npm test` | Passed; 6 files and 46 tests on Vitest 4.1.12. |
| Build | `npm run build` | Exit 0. |
| Live server/API checks | One-shot `node --import tsx --input-type=module` smoke using `startServer()` and HTTP fetch on port 43128 | Health and connected readiness HTTP 200; invalid registration HTTP 400 with `VALIDATION_ERROR` and `email`/`password` field errors; disconnected readiness HTTP 503 with no database details. Server closed cleanly. |
| Full dependency audit | `npm audit` | Exit 0; 0 vulnerabilities. |
| Production dependency audit | `npm audit --omit=dev` | Exit 0; 0 vulnerabilities. |
| Working tree secret check | `git ls-files --error-unmatch .env`; `git check-ignore -v .env` | `.env` is not tracked and is ignored by `.gitignore`; no local `.env` file was present during this review. |

Audit remediation: the previous audit found moderate `@vitest/mocker` path-traversal/mock-registration advisories and critical `tinypool` worker-option prototype-pollution/RCE advisories through Vitest 3.2.7. Updated the dev dependency to `vitest@^4.1.12` (Node >=20 supported, compatible with the project's Vite 7); the patched tree uses `@vitest/mocker@4.1.12` and no vulnerable `tinypool`. The full suite passes and both audits now report zero. This avoids npm's suggested forced Vitest 5 upgrade.

## Historical Phase 2 verification claims (not re-run in this repair)

| Check | Exact command | Result |
|---|---|---|
| Lint | `npm run lint` | Exit 0. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Tests | `npm test` | Exit 0; 2 files and 17 tests passed, including registration/verification/login/logout, lockout, CSRF, password reset and session invalidation, reserved slugs, seed refusal, and tenant isolation. |
| Build | `npm run build` | Exit 0. |
| Live server | `npm run dev` with temporary process-only settings, port 3100, and a unique local MongoDB database | MongoDB connected; server listened on port 3100. Server and isolated database were stopped/removed after smoke testing. |
| Live auth smoke | PowerShell `Invoke-RestMethod` requests to `/api/auth/csrf`, register, verify-email, login, `/api/auth/me`, slug availability, workspace create, forgot-password, and reset-password | Passed. Signup role remained `user`; `admin` slug reported unavailable and create returned 409; session cookie was HttpOnly; reset invalidated a previously valid session (401), and the new password logged in. |
| Admin seed | `npm run seed:admin` twice with temporary credentials and an isolated database | First run exited 0 and created the superadmin; second exited 1 with “An existing superadmin was found; refusing to seed a second time.” Isolated database removed afterward. |
| HTTP log redaction | Reviewed live Pino request logs | Cookies, `Set-Cookie`, and `x-csrf-token` were redacted. Development verification/reset links were logged for the local flow. |

SMTP delivery was not tested against a real provider. The API smoke run did not stop the pre-existing shared MongoDB service.

## Historical Phase 3 verification claims (not re-run in this repair)

| Check | Exact command | Result |
|---|---|---|
| Install | `npm ci --no-audit --no-fund` | Exit 0; 339 packages restored. npm warned that the locked ESLint version is deprecated and that esbuild's install script is not approved by the local install-script policy. |
| Lint | `npm run lint` | Passed; exit 0. |
| Typecheck | `npm run typecheck` | Passed; exit 0. |
| Tests | `npm test` | Passed; 3 files and 23 tests. |
| Build | `npm run build` | Passed; exit 0. |
| Production dependency audit | `npm audit --omit=dev` | Passed; 0 production dependency vulnerabilities reported. |
| Full dependency audit | `npm audit` | Historical Phase 3 run found 3 development dependency findings (1 moderate, 2 critical) in Vitest 3.2.7's `@vitest/mocker`/`tinypool` chain. A later historical B-2 record reported upgrading to Vitest 4.1.12, zero findings, and 46 passing tests; no audit was run during this repair. |
| DEMO seed/cleanup | `npm run seed:demo`; `npm run seed:demo:clear` against a uniquely named local database | Passed; created DEMO draft records, removed manifest-owned records, preserved a separately inserted project, then dropped only the isolated test database. |
| Publish/unpublish | `npx vitest run server/src/tests/portfolio.test.ts` | Passed; 1 file and 4 tests; also included in the passing full suite. |

The S3 code path has not been exercised against a cloud account. Asset responses use the API endpoint (including for S3) so unpublished or suspended-workspace assets are not exposed through a direct public object URL.

<<<<<<< HEAD
## B-5 completion record (Phase 4)

**Status: VERIFIED.** B-5 adds tenant-scoped project milestones/releases and badge definitions/awards, shared Zod contracts, owner CRUD/public serializers, a six-definition idempotent seed, and Supertest coverage. User confirmed chronological release ordering: releases are always sorted by descending `releaseDate` then descending `version`; milestones have a `sortOrder` and manual reorder endpoint, while releases intentionally do not have a manual reorder operation.
=======
## Historical B-5 completion record (Phase 4; not current verification)

**Historical status claim: implementation and tests were reported as complete; B-5 was not re-verified during this repair.** The approved B-5 deviation is Option A: releases sort automatically newest-first by `releaseDate`, then `version`; no manual release reorder endpoint is implemented, while milestone reorder remains available.
>>>>>>> 97570f04 (folio)

| Check | Exact command | Result |
|---|---|---|
| Targeted B-5 tests | `npx vitest run server/src/tests/timeline-badges.test.ts` | Passed; 1 file, 6 tests. Covers milestone date/stage validation, completion confirmation, release duplicate `409` field errors and ordering, private timeline/release filtering, badge issuance/revocation, automatic-award idempotency, six platform definitions, and tenant isolation for milestones/releases/awards. |
<<<<<<< HEAD
| Full tests | `npm test` | Passed; 4 source files, 29 tests. Vitest is restricted to `server/src/tests/**/*.test.ts` so compiled `dist/` copies are not run a second time. |
=======
| Full tests | `npm test` | Passed; 8 files, 58 tests. |
>>>>>>> 97570f04 (folio)
| Lint | `npm run lint` | Exit 0. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Build | `npm run build` | Exit 0. |
| OpenAPI syntax | Node.js `js-yaml` parse of `docs/openapi.yaml` | Parsed successfully; OpenAPI 3.1.0, 46 paths. |
| Platform badge seed | `npm run seed:badges` twice against isolated database `qm-portfolio-b5-seed-final-20261126`; counted `badgedefinitions` where `tenantId: null` and checked the Open-Source Contributor rule | Both runs exited 0; final count was 6 and the Open-Source Contributor badge has no auto-award rule. The isolated database was dropped afterward. |
| Full dependency audit | `npm audit` | Exit 0; 0 vulnerabilities. |
| Production dependency audit | `npm audit --omit=dev` | Exit 0; 0 vulnerabilities. |

<<<<<<< HEAD
=======
## Historical B-7 completion record (backend prompt Phase 6; not current verification)

**Historical status claim: implementation and tests were reported as complete; B-7 was not re-verified during this repair.** Its existing files were preserved and not modified as part of this approved B-1 to B-6 repair.

The cache refresh interval is six hours, ETags are used where supplied, rate-limit headers are recorded internally, and cache retention is TTL-limited to 30 days so stale data remains available after transient failures. Manual contribution records cannot claim provider verification; provider-imported record content cannot be altered by owners (visibility changes remain allowed).

| Check | Exact command | Result |
|---|---|---|
| B-7 tests | `npx vitest run server/src/tests/coding-profiles.test.ts` | Passed; 1 file, 6 tests. Tests mock `fetch` (no external provider requests) and cover GitHub success, ETag/304, missing token, configured-token privacy, 404, rate limits with/without cache, provider outage stale fallback, official GitLab/Codeforces hosts, public DTO privacy, and tenant isolation/ownership. |
| Full tests | `npm test` | Passed; 5 files, 35 tests. Run after removing generated `dist/` output so Vitest only collects source tests. |
| Lint | `npm run lint` | Exit 0. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Build | `npm run build` | Exit 0. Generated `dist/` output was removed after verification. |
| OpenAPI | Node.js `js-yaml` parse and required B-7 path checks | Parsed OpenAPI 3.1.0; 55 paths including all 9 B-7 path patterns. |

The historical B-7 provider tests did not make real provider calls, according to the prior record. B-6 is implemented in this repair; that does not verify B-7 functionality or its historical test claims.

## Current repair verification record

This is the only section in this document that reports checks executed during the current repair.

| Check | Exact command | Result |
|---|---|---|
| B-6 focused tests | After read-only preflight confirmed the database did not exist, `npx vitest run server/src/tests/learning.test.ts` with `LEARNING_TEST_DB_NAME=qm-learning-repair-08ecb67bdfd3` | Passed; 1 file, 6 tests. Tests cover activity/milestone CRUD, filters, validation, skill status, timezone and DST calendar behavior, all-day dates, a mid-week month start, public privacy including linked-ID and Goal-note exclusions, and tenant isolation. The isolated test database was left in place; no database or collection was dropped. |
| B-8 focused tests | `npx vitest run --pool=threads --maxWorkers=1 --no-file-parallelism server/src/tests/content-cms.test.ts` | Passed; 1 file, 7 tests. Covers PDF MIME/extension/signature/size checks, resume visibility/expiry and active-version invariant, article draft/schedule/idempotency and Markdown injection, testimonial consent withdrawal, guestbook timing/honeypot/link/duplicate/rate/report/bulk behavior, tenant isolation, and owner authentication. The configured MongoDB is standalone, so `withTransaction` is callback-mocked in this test run; commit/rollback behavior requires a replica set or mongos and was not verified here. |
| B-8 typecheck | `npm run typecheck` | Passed; exit 0. |
| B-8 scoped lint | `npx eslint server/src/models/content-cms.ts server/src/modules/content-cms.ts server/src/middleware/pdf-upload.ts server/src/routes/owner-content-cms.routes.ts server/src/routes/public-content-cms.routes.ts shared/content-cms.ts server/src/tests/content-cms.test.ts` | Passed; exit 0. |
| B-8 OpenAPI | Node.js `js-yaml` parse, local `$ref` resolution, and required B-8 path checks | Passed; OpenAPI 3.1.0; all 21 B-8 route patterns present and local references resolved. |
| Lint | `npm run lint` | Passed; exit 0. |
| Typecheck | `npm run typecheck` | Passed; exit 0. |
| Build | `npm run build` | Passed; exit 0. Generated `dist/` output was left in place. |
| OpenAPI | Node.js `js-yaml` parse, local `$ref` resolution, and required B-6 path checks | Parsed OpenAPI 3.1.0; 62 paths; all 348 local references and all 7 B-6 paths resolved. |
| Diff whitespace | `git diff --check` | Passed; exit 0. Git emitted LF-to-CRLF conversion warnings for `.env.example`, `README.md`, and `docs/IMPLEMENTATION_STATUS.md`. |
| Full suite | `npm test` | Skipped. Vitest includes every `server/src/tests/**/*.test.ts`. Database-backed tests connect to process-ID-derived local database names and call `deleteMany` in `afterEach`. A read-only MongoDB inventory found 159 existing process-scoped portfolio test databases; the database names assigned to all future suite workers could not be proven unused/disposable, so destructive tests were not run. |
| B-7 targeted tests | `npx vitest run server/src/tests/coding-profiles.test.ts` | Passed; 1 file and 6 tests. Covers official GitHub/provider sync behavior, stale cache fallback, safe provider errors, missing and configured GitHub tokens, manual-only providers, public DTO privacy, and tenant isolation. |
| B-9 focused tests | `npx vitest run --pool=threads --maxWorkers=1 --no-file-parallelism server/src/tests/passports.test.ts server/src/tests/passport-public-sections.test.ts` | Passed; 2 files and 6 tests. Covers owner/public/superadmin routes, QR decoding, section visibility and privacy (including hidden profile location), generic passport 404 behavior and rotation, credential verification, expiry, revocation, and tenant isolation. |
| B-9 scoped lint | `npx eslint server/src/models/passports.ts server/src/modules/passports/serializers.ts server/src/modules/passports/credential-verification.service.ts server/src/routes/owner-passports.routes.ts server/src/routes/public-passports.routes.ts server/src/routes/admin-credentials.routes.ts server/src/tests/passports.test.ts server/src/tests/passport-public-sections.test.ts shared/passports.ts` | Passed; exit 0. |
| Repository lint | `npm run lint` | Failed on three lint findings outside B-9: `_mimeType` in `server/src/modules/assets/storage.ts`; unused `remove` and `scheduled` in `server/src/tests/content-cms.test.ts`. These were not changed as part of B-9. |
| Typecheck | `npm run typecheck` | Passed; exit 0. |
| Build | `npm run build` | Passed; exit 0. |
| OpenAPI | YAML parse, local `$ref` resolution, and B-9 route/schema checks | Passed; OpenAPI 3.1.0, 92 paths, 528 local references resolved, and all 9 B-9 path entries present. |
| B-10 focused tests | `npx vitest run server/src/tests/career.test.ts --pool=threads --maxWorkers=1` | Passed; 1 file, 4 tests. Covers fixed weighted scoring, assessment score change, public selected-item/contact privacy, recommendation uniqueness and snooze expiry, and assertTenantIsolation for all three B-10 models. |
| B-10 typecheck | `npm run typecheck` | Passed; exit 0. |
| B-10 scoped lint | `npx eslint server/src/models/career.ts server/src/modules/career/rubrics/v1.ts server/src/routes/owner-career.routes.ts server/src/routes/public-recruiter.routes.ts shared/career.ts server/src/tests/career.test.ts` | Passed; exit 0. |
| B-10 OpenAPI | Node.js `js-yaml` parse, local `$ref` resolution, and required route checks | Passed; OpenAPI 3.1.0, 98 paths, 548 local references resolved, and all 6 B-10 paths present. |

### B-10 implementation summary

Added tenant-unique recruiter profiles, immutable career assessment history with v1 weighted readiness scoring, and tenant/rule-unique recommendations with snooze expiry. The owner APIs validate related IDs against the active tenant; public recruiter DTOs include only selected published resources, allowlisted public resumes, and individually enabled contacts. Imported rubric values are server-computed, every score input carries its source and weight, and public lookup is rate-limited. B-10 route schemas and privacy behavior are documented in the API contract, OpenAPI, and README.

### B-6 implementation summary

Added tenant-scoped `LearningActivity` and `LearningMilestone` models and indexes; shared Zod schemas; owner CRUD, activity filters, learning calendar, and skill-status routes; and a public learning route with explicit whitelisted DTOs. Skill practice/review properties and owner-only Goal progress notes were added. Calendar instants are stored in UTC with IANA timezone data kept separately; timed events use the requested timezone, while all-day event dates remain stable. Public learning includes only public records and omits notes, private notes, linked IDs, and Goal progress notes.

### B-8 implementation summary

Added transactional resume creation/activation with a tenant-scoped active-version invariant, five-minute private signed URLs, B-8 article/testimonial owner item reads, safer Markdown output neutralization, and one-use server-issued guestbook timing challenges. Added B-8 integration tests and documented the owner/public routes and payload schemas in the API contract, OpenAPI, and README. The current test database is standalone; use a replica set or mongos to exercise MongoDB transaction commit/rollback in an integration run.

### Approved B-5 decision and B-1 documentation correction

B-5 Option A is documented: releases are automatically ordered newest-first by release date then version, with no release reorder endpoint; project milestone reordering remains. The backend prompt map is now consistently B-1 = Phase 0 through B-17 = Phase 16 in the architecture and status overview. Historical test claims are labelled historical rather than current verification.

>>>>>>> 97570f04 (folio)
## Update rules

- Record concrete repository evidence for status changes.
- Use `Verified` only after running the relevant check successfully.
- Record failed checks and blockers accurately.
- Update this document after meaningful implementation work.
