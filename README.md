# ReForge ⚡

[![Build Status](https://img.shields.io/badge/build-passing-brightgreen.svg)]() [![Tests](https://img.shields.io/badge/tests-62%20passed%20%7C%200%20failed-brightgreen.svg)]() [![Node.js](https://img.shields.io/badge/node.js-%3E%3D22.23.4-blue.svg)]() [![REA](https://img.shields.io/badge/REA%20CLI-v6.9.0-blueviolet.svg)]() [![Stack](https://img.shields.io/badge/stack-React%2019%20%2B%20NestJS%20%2B%20MongoDB%20%2B%20BullMQ-orange.svg)]() [![License](https://img.shields.io/badge/license-MIT-green.svg)]()

> **AI-Powered Reverse-Engineering Documentation and Modernization Blueprint Platform.**

ReForge transforms complex software applications a user is authorized to inspect into **portable, evidence-backed, AI-agent-ready development blueprints**. It bridges the gap between raw reverse engineering static analysis and modern autonomous coding agents (Claude Code, Codex, Cursor).

---

## 🌟 Key Features

- **🛡️ Secure Intake & Archive Inspection:** Zero-dependency static inspector protecting against path traversal (`../`), malicious symbolic links, null-byte exploits, and decompression bombs (ZIP, TAR, Electron ASAR, JavaScript bundles).
- **⚙️ Asynchronous Task Processing:** Decoupled background task execution powered by **Redis** and **BullMQ** with strict state machine transition guards and idempotent job deduplication.
- **🔍 Verified Static Analysis Engine:** Verified integration contract with **REA (Reverse Engineer Anything) 6.9.0** running under Node.js 22.23.5.
- **🔬 Epistemic Rigor:** Every architectural finding is strictly tagged by epistemic status: `observed` (proven with file/line evidence records), `inferred` (high-confidence AST deduction), `proposed` (modernization suggestions), or `unknown`.
- **📜 Portable Zod Contracts:** Decoupled `@reforge/contracts` schema package ensuring canonical blueprints remain independent of database storage layers.
- **🏢 Multi-Tenant Isolation:** Enforced tenant boundary at both the API guard and database indexing layer (`{ ownerId: 1, slug: 1 }`).
- **📡 Real-Time Progress Tracking:** Live Server-Sent Events (SSE) stream delivering stage milestones, progress percentages, and sanitized execution logs to the frontend.
- **⚖️ Privacy & Lawful-Use Guardrails:** Mandatory lawful-use authorization attestation checklist on every submission, automated credential/token redaction, and strict external LLM opt-in (default off).

---

## 📐 Architecture

ReForge is architected as a modular TypeScript monorepo using pnpm workspaces:

```mermaid
flowchart TD
    subgraph Client["Frontend (React 19 + Vite)"]
        UI[Dashboard & Projects UI]
        Upload[Safe Artifact Submission]
        Progress[SSE Job Tracker & Logs]
        Matrix[Capability Preflight Badge]
    end

    subgraph API["Backend API (NestJS + Express)"]
        AuthG[Auth & Tenant Isolation Guard]
        ProjectsCtrl[Projects Controller]
        SourcesCtrl[Sources & Intake Controller]
        JobsCtrl[Jobs & SSE Controller]
        CapCtrl[Capabilities Controller]
    end

    subgraph Subsystems["Queue & Processing Engine"]
        Redis[(Redis Unix Socket / Port 6379)]
        BullQueue[BullMQ 'analysis-jobs' Queue]
        Worker[Analysis Processor Worker]
        REA[REA CLI 6.9.0 Engine]
    end

    subgraph Storage["Persistence & Artifacts"]
        MongoDB[(MongoDB Database)]
        FileStore[Content-Addressed Storage storage/artifacts/sha256]
    end

    UI -->|HTTP / REST| API
    Progress -->|SSE Events /api/v1/.../events| JobsCtrl
    SourcesCtrl -->|Inspect & Hash| FileStore
    SourcesCtrl -->|Metadata| MongoDB
    ProjectsCtrl -->|Persist| MongoDB
    JobsCtrl -->|Enqueue| BullQueue
    BullQueue --> Redis
    Worker -->|Consume| BullQueue
    Worker -->|Preflight Checks| FileStore
    Worker -->|Static AST Analysis| REA
    Worker -->|Update Status & Milestones| MongoDB
```

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite 6, TypeScript, Modern CSS Variables Dashboard |
| **Backend** | Node.js (v22.23.5), NestJS 11, Express, Multer |
| **Database** | MongoDB 7+, Mongoose (`@nestjs/mongoose`) |
| **Background Jobs** | Redis 7+, BullMQ 5 (`@nestjs/bullmq`) |
| **Analysis Engine** | REA (Reverse Engineer Anything) CLI v6.9.0 |
| **Shared Contracts** | Zod 3.24 (`@reforge/contracts`, `@reforge/core`) |
| **Testing** | Vitest 3, Supertest, `mongodb-memory-server` |
| **Monorepo Tooling** | pnpm workspaces (7 packages/apps) |

---

## 📁 Repository Layout

```text
ReForge/
├── client/                     # React 19 + Vite frontend application
│   ├── src/components/         # ArtifactUploadForm, JobProgressDashboard, CapabilityBadge
│   └── src/services/           # Typed API client and SSE consumer
├── server/                     # Node.js + NestJS backend API
│   ├── src/auth/               # Authentication, password hashing, and AuthGuard
│   ├── src/projects/           # Project management and tenant isolation
│   ├── src/sources/            # ArchiveInspector, file intake, content-addressed storage
│   ├── src/jobs/               # BullMQ queue, AnalysisProcessor worker, and SSE streams
│   └── src/capabilities/       # Engine preflight diagnostic probes
├── packages/
│   ├── contracts/              # Portable Zod schemas (Blueprints, Findings, Tasks, Policy)
│   ├── core/                   # Pure domain rules and state transition guards
│   ├── evidence/               # Evidence normalization and confidence validators
│   └── docs-renderer/          # Blueprint to Markdown rendering engine
├── docs/                       # Production architectural and security specifications
│   ├── ARCHITECTURE.md         # Detailed system and persistence design
│   ├── API.md                  # REST API contract and SSE event specification
│   ├── SECURITY.md             # Threat model, archive safety, and lawful-use attestation
│   ├── DEVELOPMENT.md          # Environment setup and developer workflow
│   └── adr/                    # Architectural Decision Records (ADR-001 through 005)
├── fixtures/                   # Synthetic authorized application samples for testing
├── scripts/                    # Maintenance scripts (e.g., sync-indexes.ts)
├── AGENTS.md                   # Agent execution contract and engineering rules
├── MEMORY.md                   # Active verified engineering memory
└── package.json                # Root workspace configuration
```

---

## 🚀 Quickstart

### Prerequisites
- **Node.js:** `>=22.23.4` (tested and verified with Node `v22.23.5`).
- **pnpm:** `v11.6.0+`.
- **Redis:** Redis Server installed (`/usr/bin/redis-server`).
- **REA CLI:** `rea@6.9.0` (`npm install -g rea@6.9.0`).

### 1. Installation
```bash
# Clone the repository
git clone https://github.com/organization/ReForge.git
cd ReForge

# Install all monorepo dependencies
pnpm install
```

### 2. Start Local Redis Daemon
For secure local development without exposing TCP network ports:
```bash
mkdir -p storage
LC_ALL=C LANG=C redis-server --port 0 --unixsocket $(pwd)/storage/redis.sock --daemonize yes
```

### 3. Build All Workspace Packages
```bash
pnpm -r run build
```

### 4. Start Development Servers
In separate terminal sessions:

```bash
# Start backend API (http://localhost:3000)
pnpm --filter @reforge/server run dev

# Start frontend dashboard (http://localhost:5173)
pnpm --filter @reforge/client run dev
```

---

## 🧪 Testing & Verification

ReForge enforces strict automated test coverage across contracts, domain logic, and end-to-end integration:

```bash
# Run all automated test suites across the monorepo (62 tests)
pnpm -r run test
```

### Test Suite Breakdown
- **Contracts Unit Tests (`@reforge/contracts`):** 10/10 tests validating Blueprint schema, circular dependency rejection, attestation verification, and token redaction.
- **Evidence Normalization Tests (`@reforge/evidence`):** 6/6 tests validating AST evidence extraction, IPC/ContextBridge discovery, strict provenance verification, and epistemic boundaries.
- **Phase 1 E2E Integration Suite (`@reforge/server`):** 17/17 tests verifying user registration, login, JWT authentication, and strict multi-tenant project isolation.
- **Phase 2 Intake & Jobs E2E Suite (`@reforge/server`):** 16/16 tests verifying malicious ZIP path traversal rejection (`../../etc/passwd`), symlink rejection, content-addressed storage, BullMQ queue processing, worker transitions, and idempotent submissions.
- **Phase 3 Investigation Engine E2E Suite (`@reforge/server`):** 13/13 tests verifying real REA AST analysis, IPC/API channel recovery, locators preservation, human finding review workflow, raw evidence streaming, and timeout/cancellation handling.

---

## 🔒 Security & Lawful-Use Boundaries

- **Static Analysis Only:** ReForge never executes submitted applications dynamically. All uploaded artifacts are treated strictly as data.
- **Archive Safety:** Pure-TypeScript `ArchiveInspector` validates ZIP central directories, ASAR header trees, and TAR blocks before any file is extracted.
- **Worker Isolation:** Process-level resource limits (memory, execution timeouts, output buffers) are strictly enforced. Containerized sandboxing is required before public binary intake.
- **Lawful-Use Requirement:** Submissions require explicit user confirmation of lawful reverse-engineering purpose (`authorized_modernization`, `interoperability`, `security_audit`, or `educational_study`) and intellectual property disclaimers.

---

## 📚 Documentation Index

- [System Architecture](file:///home/rails/Work/Github-Repos/ReForge/docs/ARCHITECTURE.md)
- [REST API Specification](file:///home/rails/Work/Github-Repos/ReForge/docs/API.md)
- [Security & Threat Model](file:///home/rails/Work/Github-Repos/ReForge/docs/SECURITY.md)
- [Development & Contributing Guide](file:///home/rails/Work/Github-Repos/ReForge/docs/DEVELOPMENT.md)
- [Architectural Decision Records (ADRs)](file:///home/rails/Work/Github-Repos/ReForge/docs/adr/)
  - [ADR-001: REA CLI Execution Contract](file:///home/rails/Work/Github-Repos/ReForge/docs/adr/ADR-001-rea-cli-contract.md)
  - [ADR-002: MongoDB + Mongoose Persistence Architecture](file:///home/rails/Work/Github-Repos/ReForge/docs/adr/ADR-002-mongodb-persistence.md)
  - [ADR-003: Worker Isolation & Sandboxing Requirements](file:///home/rails/Work/Github-Repos/ReForge/docs/adr/ADR-003-worker-isolation.md)
  - [ADR-004: Lawful Use, Privacy & Secret Redaction](file:///home/rails/Work/Github-Repos/ReForge/docs/adr/ADR-004-privacy-and-consent.md)
  - [ADR-005: Safe Intake Validation & Queue Architecture](file:///home/rails/Work/Github-Repos/ReForge/docs/adr/ADR-005-safe-intake-and-queue-architecture.md)
  - [ADR-006: REA Investigation Engine & Evidence Normalization](file:///home/rails/Work/Github-Repos/ReForge/docs/adr/ADR-006-rea-investigation-and-evidence-normalization.md)

---

## 📄 License & Legal Notice

This project is licensed under the [MIT License](LICENSE).

**Legal Notice:** ReForge is designed exclusively for inspecting software that the operator has lawful authorization, permissions, or statutory rights (such as interoperability exceptions) to analyze. Reverse engineering does not convey rights to third-party intellectual property or proprietary assets.
