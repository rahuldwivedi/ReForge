# ADR-002: MongoDB + Mongoose Persistence Architecture

- **Status:** Accepted
- **Date:** 2026-11-17
- **Author:** ReForge Engineering

## Context
ReForge is a reverse-engineering documentation and development blueprint platform. The platform handles semi-structured evidence records, epistemic findings, requirement matrices, and blueprint versions.
Previously considered SQL/Prisma was replaced by MongoDB + Mongoose (`@nestjs/mongoose`) to better fit hierarchical and document-oriented data structures while isolating large binaries.

## Architectural Decisions

### 1. Separation of Concerns
- **Object Storage (S3 / MinIO):** Large raw uploaded applications (`.asar`, `.zip`), multi-megabyte raw REA evidence JSON bundles, and generated export ZIP packages reside in private object storage.
- **MongoDB:** Structured metadata, projects, normalized findings, evidence locators, requirements, tasks, and audit logs reside in MongoDB collections. Documents stay well below the 16MB BSON limit.

### 2. Collection Layout & Relationship Strategy
- Potentially unbounded collections are stored as **distinct collections referenced by `projectId` / `blueprintId`**:
  - `users`
  - `projects`
  - `source_artifacts`
  - `analysis_jobs`
  - `evidence_records`
  - `findings`
  - `requirements`
  - `blueprints`
  - `development_tasks`
  - `progress_records`
  - `decisions_and_blockers`
  - `audit_events`
- Strictly bounded sub-structures are embedded directly (e.g. `targetStack` in `projects`, `qaReport` and high-level `phases` in `blueprints`).

### 3. Tenant Isolation & Multi-Project Authorization
- Every query scoped to a project MUST enforce `ownerId` and `projectId` derived strictly from authenticated session state.
- Client-supplied owner IDs are ignored.
- Input payloads are parsed by Zod contracts to sanitize and strip NoSQL operator injection keys (`$` or `.`).

### 4. Index Management & Schema Evolution Policy
- **No Automatic Production `syncIndexes()`:** Automatic `Model.syncIndexes()` is explicitly prohibited in production to prevent unintended index drops, performance stalls, or race conditions during rolling deployments.
- **Controlled Scripting:** Index creation and updates must be reviewed and executed via controlled administrative scripts (`scripts/sync-indexes.ts`) during deployment maintenance windows.
- **Compound & Unique Constraints:**
  - `projects`: unique `{ ownerId: 1, slug: 1 }`
  - `analysis_jobs`: unique `{ projectId: 1, idempotencyKey: 1 }`
  - `evidence_records`: unique `{ projectId: 1, evidenceId: 1 }`
  - `findings`: unique `{ projectId: 1, findingId: 1, revision: 1 }`
  - `requirements`: unique `{ blueprintId: 1, requirementId: 1 }`
  - `development_tasks`: unique `{ blueprintId: 1, taskId: 1 }`
  - `decisions_and_blockers`: unique `{ projectId: 1, refId: 1 }`

### 5. Transactions
- Multi-document atomic operations (e.g., job finalization and finding writes) utilize MongoDB `ClientSession` transactions.
- A single-node replica set is configured in development Compose to mirror production replica-set capabilities.

## Consequences
- Canonical Zod contracts (`packages/contracts`) remain technology-independent of Mongoose schemas and internal MongoDB fields (`_id`, `__v`).
- Database connections, Mongoose schema modules, and persistence services will be implemented in Phase 1.
