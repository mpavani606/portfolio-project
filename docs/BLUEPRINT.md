<<<<<<< HEAD
# Portfolio project blueprint

## Inspection basis

This document records the repository as inspected on 2026-11-25. The repository contains three empty README files and no application source code, package manifests, lockfiles, configuration files, database definitions, API specifications, or tests. The requested architecture and product requirements are not otherwise present in the repository. This document therefore distinguishes observed facts from the intended product described by the user's frontend prompts.

## Actual repository structure

```text
portfolio project/
- ai-service/
  - readme.md                     (empty)
- backend/
  - readme.md                     (empty)
- frontend/
  - readme.md                     (empty)
- docs/                           (project documentation)
  - BLUEPRINT.md
  - IMPLEMENTATION_STATUS.md
```

There are no tracked application files in the inspected repository. No existing application files were changed while preparing this blueprint.

## Actual architecture and technology

| Area | Observed implementation |
|---|---|
| Frontend | No source files, entry point, router, components, assets, package manifest, or build configuration found. The `frontend/` directory contains only an empty README. |
| Backend | No server source, routes, middleware, package manifest, or API contract found. The `backend/` directory contains only an empty README. |
| Database | No database client, schema/model definitions, migrations, seed data, or database configuration found. The database technology is unknown. |
| AI service | No service source, API, model integration, package manifest, or configuration found. The `ai-service/` directory contains only an empty README. |
| Shared code | No `shared/` directory, shared schemas, or shared types found. |
| Tests and CI | No tests, test configuration, GitHub Actions workflow, or other CI configuration found. |
| Tooling and dependencies | No `package.json`, lockfile, Vite/Tailwind/TypeScript configuration, or dependency installation metadata found. No technology stack can be confirmed from code. |

## Intended product context from supplied frontend prompts

The prompts describe PORTFOLIO v4.0 as a multi-user developer portfolio and career platform. They request a React + Vite + TypeScript client, React Router, Tailwind CSS, TanStack Query, React Hook Form, Zod schemas from a shared package, and Vitest/React Testing Library/Playwright tests. They also describe a backend API, shared schemas, and an AI service. These are requested targets only; none are evidenced by the inspected source tree.

The prompts mention features such as authentication, onboarding, public portfolio pages, owner dashboards, projects, skills, achievements, career information, messaging, and later career/community/builder features. No feature can be marked implemented based on the current source tree.

## API and integration state

No API endpoints or request/response contracts are present in repository files. In particular, no implementation or contract was found for `/api/ready`, authentication, onboarding, owner overview, CSRF, or any other endpoint referenced by the frontend prompts. A frontend cannot safely be wired to a verified backend contract yet.

## Architectural next steps

1. Add and review the backend phase specifications and implementation, including the endpoint contracts and shared schemas required by the client.
2. Record backend phase evidence in `IMPLEMENTATION_STATUS.md`; do not treat a prerequisite as complete based on a prompt alone.
3. Establish the actual frontend package/toolchain and document its entry point, routes, API layer, and tests once implemented.
4. Add database and AI-service architecture details only when source/configuration or authoritative specifications are available.

=======
# QM Portfolio --- Project Blueprint

## 1. Project Overview

QM Portfolio is a smart AI-powered student and professional portfolio platform. It enables users to present their education, skills, projects, certificates, resume, and professional links through a shareable public portfolio.

The platform supports public self-registration with email verification. Public signup always creates a regular user; privileged accounts are created only through the one-time initial-superadmin seed and future authorized administration workflows. This scope was approved for the Phase 2 backend implementation.

## 2. Goals

- Provide each user with a professional, shareable portfolio.
- Allow users to maintain education, skills, projects, certificates, and profile details.
- Support links to GitHub, LinkedIn, and YouTube.
- Support PDF and image uploads where appropriate.
- Provide multilingual user-facing content.
- Add portfolio-building and AI assistance features in later releases.

## 3. Proposed Technology

- Frontend: React
- Backend: Node.js and Express
- Database: MongoDB with Mongoose
- Authentication: Verified public registration, secure login, server-side sessions, and a one-time superadmin bootstrap
- File handling: PDF/image upload
- AI: Optional service for later-release suggestions

The repository's actual dependencies and implementation must be checked before treating this proposal as the implemented stack.

## 4. User Roles

### Administrator

- Sign in to the admin area.
- Create user accounts.
- Assign automatically generated R1 user IDs and initial passwords.
- View and manage user accounts.

### Portfolio User

- Sign in using administrator-provided credentials.
- Maintain profile and education information.
- Add and manage projects.
- Add GitHub, LinkedIn, and YouTube links.
- Upload permitted PDF and image files.
- Preview and share a public portfolio.

## 5. Functional Scope by Release

### Release 1 --- Core Platform

- Admin login.
- Public user registration with email verification; signup cannot assign roles.
- Authorized administrator account provisioning remains a planned workflow and uses generated R1 user IDs and initial credentials.
- One-time initial superadmin bootstrap from environment-provided credentials.
- User dashboard.
- Profile and education management.
- Ability to add multiple projects.
- GitHub, LinkedIn, and YouTube links.
- PDF and image uploads.
- Public portfolio page.
- Three-language interface support.

### Release 2 --- Portfolio Enhancements

- Portfolio score.
- QR code for portfolio sharing.
- Resume builder.
- Portfolio timeline.
- Visitor analytics.
- Certificate verification.
- Additional portfolio themes.

### Release 3 --- AI and Collaboration

- AI resume suggestions.
- AI project-description suggestions.
- Team collaboration.
- Visitor feedback.
- Admin reports.
- PDF export.

## 6. High-Level Architecture

1. React frontend presents public pages, login screens, admin tools, and user dashboards.
2. Express backend exposes API endpoints and enforces authentication and authorization.
3. MongoDB stores users, profile information, education, projects, and related metadata.
4. Upload handling stores files using the configured storage provider and saves file references.
5. Optional AI capabilities are introduced only when their service and integration are implemented.

## 7. Security and Quality Requirements

- Hash passwords; never store plaintext passwords.
- Protect private routes and API endpoints.
- Enforce admin-only account creation on the server, not only in the UI.
- Validate and sanitize incoming data.
- Validate upload type and size.
- Keep secrets in environment variables; do not commit `.env`.
- Avoid exposing private user information on public portfolio pages.
- Provide clear loading, empty, success, and error states.
- Make the interface responsive and accessible.

## 8. Core Data Areas

The implementation may use separate collections or an equivalent schema for users and roles, profiles, education, projects, uploaded assets, certificates, visitor analytics (later release), and feedback (later release). Exact schemas must follow the existing repository conventions after inspection.

## 9. Acceptance Criteria

- Users can register, verify email, sign in, and manage their own permitted portfolio data.
- Public signup cannot assign privileged roles; superadmin bootstrap refuses repeat seeding.
- Generated user IDs are unique for administrator-provisioned accounts.
- Users can sign in and manage their own permitted portfolio data.
- Public portfolio pages expose only intended public fields.
- Project, link, and upload workflows validate input and report errors.
- Release 1 language support is usable across the relevant interface.
- Protected APIs reject unauthenticated or unauthorized requests.

## 10. Scope and Change Control

This blueprint records intended scope, not proof of implementation. Before changing code, inspect the existing repository and compare it with this document. Preserve working conventions and document any necessary scope changes in `IMPLEMENTATION_STATUS.md`.
>>>>>>> 1793c4153ba3e81a41b13ce7fa6dc512af29b8ab
