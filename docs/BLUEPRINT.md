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

