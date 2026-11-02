# ReForge Architecture Documentation

This document describes the high-level architecture, subsystem boundaries, data storage models, and job processing pipelines of **ReForge** — an AI-powered reverse-engineering documentation and development blueprint platform.

---

## 1. System Overview

ReForge transforms static application packages (JavaScript bundles, Electron ASAR packages, ZIP/TAR workspaces) into **structured, evidence-backed, AI-agent-ready development blueprints**.

```mermaid
flowchart TD
    subgraph Client["Frontend Client (React 19 + Vite)"]
        UI[App Dashboard]
        UploadForm[Artifact Intake Form]
        ProgressTracker[Job Progress Dashboard]
        CapView[Preflight Capability Matrix]
    end

    subgraph API["Backend API (NestJS + Express)"]
        AuthG[Auth & Tenant Guard]
        ProjCtrl[Projects Controller]
        SourceCtrl[Sources Controller]
        JobCtrl[Jobs Controller]
        CapCtrl[Capabilities Controller]
        SSE[SSE Event Stream]
    end

    subgraph Queue["Asynchronous Job Subsystem"]
        Redis[(Redis Unix Socket / Port 6379)]
        BullQueue[BullMQ 'analysis-jobs' Queue]
        Worker[Analysis Processor Worker]
    end

    subgraph Storage["Persistent Storage"]
        Mongo[(MongoDB Database)]
        FileStore[Content-Addressed Artifacts storage/artifacts/sha256]
    end

    subgraph Engine["Reverse Engineering Engine"]
        REA[REA CLI 6.9.0 Engine]
        Scratch[Ephemeral Scratch Workspace]
    end

    UI -->|HTTP / REST| API
    ProgressTracker -->|SSE Stream| SSE
    SourceCtrl -->|Validate & Stream| FileStore
    SourceCtrl -->|Metadata| Mongo
    ProjCtrl -->|Persist| Mongo
    JobCtrl -->|Enqueue| BullQueue
    BullQueue --> Redis
    Worker -->|Consume| BullQueue
    Worker -->|Inspect Artifact| FileStore
    Worker -->|Execute Preflight / Analysis| REA
    REA --> Scratch
    Worker -->|Update Progress & State| Mongo
```

---

## 2. Monorepo Structure & Package Workspaces

ReForge is structured as a pnpm workspace monorepo separating shared contracts, domain logic, backend services, and frontend applications:

| Path | Name | Role |
|---|---|---|
| `packages/contracts/` | `@reforge/contracts` | Portable Zod schemas for Blueprints, Findings, Evidence, Requirements, Tasks, Jobs, Artifacts, and Policies. Zero runtime dependencies other than Zod. |
| `packages/core/` | `@reforge/core` | Pure domain rules, acyclic graph validation, and state machine transition guards (`canTransitionJob`, `canTransitionArtifact`, `canTransitionProject`). |
| `packages/evidence/` | `@reforge/evidence` | Evidence normalization, confidence scoring, and quality gate validators. |
| `packages/docs-renderer/` | `@reforge/docs-renderer` | Deterministic Markdown blueprint and documentation exporter. |
| `server/` | `@reforge/server` | Node.js + NestJS application exposing authenticated REST endpoints, archive inspection, MongoDB persistence, and BullMQ queues. |
| `client/` | `@reforge/client` | React 19 + Vite single-page dashboard with real-time SSE progress tracking and artifact submission forms. |
| `scripts/` | — | Administrative maintenance scripts (e.g., `scripts/sync-indexes.ts`, `scripts/test-rea-fixture.mjs`). |
| `docs/` | — | Architectural decision records (ADRs), system specifications, and security policies. |

---

## 3. Data Persistence Architecture

### 3.1 Separation of Concerns
1. **Content-Addressed Storage (`storage/artifacts/<sha256>`):**
   - Uploaded binaries, archives, raw evidence bundles, and generated export ZIP packages are kept strictly outside MongoDB documents.
   - Deduplicated using SHA-256 hashes.
   - Kept outside public web server roots with access gated through backend authorization checks.
2. **MongoDB Database:**
   - Stores structured metadata, user credentials, project manifests, normalized findings, job status, and audit records.
   - Documents strictly adhere to the 16MB BSON limit by keeping raw code and evidence files in external storage.

### 3.2 MongoDB Collections & Indexing Strategy

Automatic index synchronization (`syncIndexes`) in production is prohibited to prevent locks and accidental index destruction during zero-downtime deployments. All indexes are reviewed and provisioned via `scripts/sync-indexes.ts`.

```
users
├── _id: ObjectId
├── email: string (unique)
├── passwordHash: string
└── role: 'user' | 'admin'

projects
├── _id: ObjectId
├── ownerId: string (indexed)
├── slug: string
├── name: string
├── targetStack: { frontend, backend, database }
├── intendedUse: string
└── Compound Index: { ownerId: 1, slug: 1 } (unique)

source_artifacts
├── _id: ObjectId
├── projectId: string (indexed)
├── ownerId: string (indexed)
├── originalFilename: string
├── sizeBytes: number
├── sha256: string (indexed)
├── detectedFormat: 'javascript_bundle' | 'electron_asar' | 'zip_archive' | 'tar_archive' | 'unknown'
├── status: 'uploaded' | 'validated' | 'rejected' | 'deleted'
├── storagePath: string
├── attestation: AuthorizationAttestation
└── Compound Index: { ownerId: 1, projectId: 1, createdAt: -1 }

analysis_jobs
├── _id: ObjectId
├── jobId: string (unique)
├── projectId: string (indexed)
├── ownerId: string (indexed)
├── sourceArtifactId: string (indexed)
├── kind: 'source.validate' | 'analysis.run' | 'findings.normalize' | ...
├── status: 'queued' | 'running' | 'completed' | 'partial' | 'failed' | 'canceled'
├── stage: 'preflight' | 'analyze' | 'normalize' | 'review' | 'generate' | 'validate' | 'export'
├── idempotencyKey: string
├── progressPercent: number
├── currentMilestone: string
├── logs: string[]
├── Compound Unique Index: { projectId: 1, idempotencyKey: 1 }
└── Compound Index: { ownerId: 1, projectId: 1, createdAt: -1 }
```

---

## 4. Background Job Queue & State Machine

Asynchronous tasks are managed using **Redis** and **BullMQ** via `@nestjs/bullmq`.

### 4.1 State Machine Transitions

Job state transitions are guarded by `@reforge/core`:

```mermaid
stateDiagram-v2
    [*] --> queued: POST /api/v1/projects/:id/jobs
    queued --> running: Worker claims job
    queued --> canceled: User requests cancel
    running --> completed: Execution successful
    running --> partial: Partial findings with non-fatal errors
    running --> failed: Fatal error encountered
    running --> canceled: AbortSignal triggered
    failed --> queued: Retry (up to 3 attempts)
    completed --> [*]
    canceled --> [*]
```

### 4.2 Idempotency Guarantees
- Clients supply an `idempotencyKey` when creating an analysis job.
- A MongoDB compound unique index `{ projectId: 1, idempotencyKey: 1 }` prevents concurrent or duplicate job submissions.
- Submitting an identical key returns the existing job record without re-enqueuing.

---

## 5. Reverse Engineering Adapter Model

The core REA integration implements the portable `AnalysisAdapter` contract defined in `@reforge/contracts`:

```typescript
export interface AnalysisAdapter {
  id: string;
  name: string;
  preflight(): Promise<{ ready: boolean; diagnostics: string[]; version: string }>;
  supports(source: { kind: string; detectedType: string }): boolean;
  analyze(input: {
    safePath: string;
    jobId: string;
    profile: string;
    signal?: AbortSignal;
  }): Promise<{
    rawEvidenceFile: string;
    summary?: Record<string, unknown>;
    coverage: Record<string, unknown>;
    warnings: string[];
  }>;
}
```

- Verified engine version: `rea@6.9.0` with Node.js `22.23.5`.
- REA processes input files only within isolated worker environments with subprocess bounds (timeout, output buffers, scratch cleanup).
