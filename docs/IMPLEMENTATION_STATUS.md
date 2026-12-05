# QM Portfolio --- Implementation Status

This status maps the backend prompts to phases consistently: B-1 = Phase 0 through B-17 = Phase 16. Historical verification records are retained below for traceability, but do not establish results for this checkout. Only the section titled **Current repair verification record** records commands actually run during the current repair. A phase is not labelled Verified unless its relevant verification was run successfully during this repair.

| Phase | Backend prompt | Backend status in this repair |
|---:|---|---|
| 0 | B-1: Initial repository audit | Prior audit record retained; phase-map documentation correction checked during this repair |
| 1 | B-2: Backend foundation | Implemented; prior verification claims are historical and not re-run during this repair |
| 2 | B-3: Authentication, workspace, tenant isolation | Implemented; prior verification claims are historical and not re-run during this repair |
| 3 | B-4: Core portfolio and CMS | Implemented; prior verification claims are historical and not re-run during this repair |
| 4 | B-5: Timelines, releases and badges | Implemented; approved Option A documented; B-5 tests not re-run during this repair |
| 5 | B-6: Learning system | Implemented; focused tests passed (1 file, 6 tests); full repository suite passed (11 files, 64 tests) on 2026-12-05. |
| 6 | B-7: GitHub, coding profiles and open source | In progress; API-backed profiles now reject owner-entered stats, but the updated Supertest suite is blocked by an unexpected syntax edit in unrelated asset storage. |
| 7 | B-8: Resume, blog, testimonials and guestbook | Implemented; focused suite passed 7/7, typecheck and scoped lint passed. Real MongoDB transaction commit remains unverified because the configured test server is standalone; the test exercised the transaction callback and invariant with a callback mock. |
| 8 | B-9: Developer passport and credential verification | Implemented; focused tests passed 6/6, typecheck and B-9 scoped lint passed. Passport profile location now respects `publicFields.location`. |
| 9 | B-10: Recruiter mode and career readiness | Implemented; targeted tests, typecheck, scoped lint, and OpenAPI validation recorded below. |
| 10 | B-11: Private job and interview tracker (Phase 10) | Implemented; focused tracker suite passed 7/7; typecheck, production build, repository lint, and OpenAPI YAML/local-reference validation passed. Full suite: 63 passed, 4 skipped; portfolio.test.ts setup failed because its configured MongoDB database name exceeded MongoDB's 63-character limit. |
| 11 | B-12: Backend prompt Phase 11 | Not assessed in this repair |
| 12 | B-13: Backend prompt Phase 12 | Not assessed in this repair |
| 13 | B-14: Backend prompt Phase 13 | Not assessed in this repair |
| 14 | B-15: Backend prompt Phase 14 | Not assessed in this repair |
| 15 | B-16: Backend prompt Phase 15 | Not assessed in this repair |
| 16 | B-17: Backend prompt Phase 16 | Not assessed in this repair |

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
| Admin seed | `npm run seed:admin` twice with temporary credentials and an isolated database | First run exited 0 and created the superadmin; second exited 1 with Î“Ã‡Â£An existing superadmin was found; refusing to seed a second time.Î“Ã‡Â¥ Isolated database removed afterward. |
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

## Historical B-5 completion record (Phase 4; not current verification)

**Historical status claim: implementation and tests were reported as complete; B-5 was not re-verified during this repair.** The approved B-5 deviation is Option A: releases sort automatically newest-first by `releaseDate`, then `version`; no manual release reorder endpoint is implemented, while milestone reorder remains available.

| Check | Exact command | Result |
|---|---|---|
| Targeted B-5 tests | `npx vitest run server/src/tests/timeline-badges.test.ts` | Passed; 1 file, 6 tests. Covers milestone date/stage validation, completion confirmation, release duplicate `409` field errors and ordering, private timeline/release filtering, badge issuance/revocation, automatic-award idempotency, six platform definitions, and tenant isolation for milestones/releases/awards. |
| Full tests | `npm test` | Passed; 8 files, 58 tests. |
| Lint | `npm run lint` | Exit 0. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Build | `npm run build` | Exit 0. |
| OpenAPI syntax | Node.js `js-yaml` parse of `docs/openapi.yaml` | Parsed successfully; OpenAPI 3.1.0, 46 paths. |
| Platform badge seed | `npm run seed:badges` twice against isolated database `qm-portfolio-b5-seed-final-20261126`; counted `badgedefinitions` where `tenantId: null` and checked the Open-Source Contributor rule | Both runs exited 0; final count was 6 and the Open-Source Contributor badge has no auto-award rule. The isolated database was dropped afterward. |
| Full dependency audit | `npm audit` | Exit 0; 0 vulnerabilities. |
| Production dependency audit | `npm audit --omit=dev` | Exit 0; 0 vulnerabilities. |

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
| Historical full suite | `npm test` | Historical result; 11 test files and 64 tests. Superseded by the current repair verification below. |
| B-7 targeted tests | `npx vitest run server/src/tests/coding-profiles.test.ts` | Passed; 1 file and 6 tests. Covers official GitHub/provider sync behavior, stale cache fallback, safe provider errors, missing and configured GitHub tokens, manual-only providers, public DTO privacy, and tenant isolation. |
| Historical B-7 regression test rerun | `npx vitest run server/src/tests/coding-profiles.test.ts` | Historical parsing failure in `storage.ts`; superseded by the successful current full-suite verification below. |
| B-7 scoped lint | `npx eslint server/src/models/coding-profiles.ts server/src/modules/integrations/provider-sync.service.ts server/src/routes/owner-coding-profiles.routes.ts server/src/routes/public-coding-profiles.routes.ts server/src/modules/portfolio/serializers.ts server/src/tests/coding-profiles.test.ts shared/coding-profiles.ts` | Passed; exit 0. |
| B-7 shared typecheck | `npx tsc --noEmit --target ES2022 --module NodeNext --moduleResolution NodeNext --strict --skipLibCheck shared/coding-profiles.ts` | Passed; exit 0. |
| B-7 schema smoke | `node --import tsx --input-type=module` with direct assertions for API-backed and manual-only `publicStats` | Passed; API-provider manual stats were rejected, while empty API stats and manual LeetCode stats were accepted. |
| OpenAPI YAML | Node.js `js-yaml` parse and B-7 path check | Passed after removing the duplicate B-5 `description` key; OpenAPI 3.1.0, 100 paths, B-7 owner/public paths present. |
| B-9 focused tests | `npx vitest run --pool=threads --maxWorkers=1 --no-file-parallelism server/src/tests/passports.test.ts server/src/tests/passport-public-sections.test.ts` | Passed; 2 files and 6 tests. Covers owner/public/superadmin routes, QR decoding, section visibility and privacy (including hidden profile location), generic passport 404 behavior and rotation, credential verification, expiry, revocation, and tenant isolation. |
| B-9 scoped lint | `npx eslint server/src/models/passports.ts server/src/modules/passports/serializers.ts server/src/modules/passports/credential-verification.service.ts server/src/routes/owner-passports.routes.ts server/src/routes/public-passports.routes.ts server/src/routes/admin-credentials.routes.ts server/src/tests/passports.test.ts server/src/tests/passport-public-sections.test.ts shared/passports.ts` | Passed; exit 0. |
| Historical repository lint | `npm run lint` | Historical failure on three lint findings; superseded by the successful current repair lint verification below. |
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


### Current repair verification - 2026-12-05

| Check | Exact command | Result |
|---|---|---|
| Diff whitespace | `git diff --check` | Passed; no whitespace errors. Git emitted an LF-to-CRLF conversion warning for `server/src/middleware/rate-limit.ts`. |
| Lint | `npm run lint` | Passed; exit 0. |
| Typecheck | `npm run typecheck` | Passed; exit 0. |
| Full suite | `npm test` | Passed; 11 test files and 67 tests. |

## Update rules

- Record concrete repository evidence for status changes.
- Use `Verified` only after running the relevant check successfully.
- Record failed checks and blockers accurately.
- Update this document after meaningful implementation work.
