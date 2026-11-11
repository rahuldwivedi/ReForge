<p align="center">
  <img src="docs/assets/reforge-banner.png" alt="ReForge Banner" width="100%" />
</p>

# ReForge ⚡

<p align="center">
  <a href="#"><img src="https://img.shields.io/badge/build-passing-brightgreen.svg" alt="Build Status" /></a>
  <a href="#"><img src="https://img.shields.io/badge/tests-260%2B%20passed%20%7C%200%20failed-brightgreen.svg" alt="Tests" /></a>
  <a href="#"><img src="https://img.shields.io/badge/node.js-%3E%3D22.23.4-blue.svg" alt="Node.js" /></a>
  <a href="#"><img src="https://img.shields.io/badge/REA%20CLI-v6.9.0-blueviolet.svg" alt="REA CLI" /></a>
  <a href="#"><img src="https://img.shields.io/badge/stack-React%2019%20%2B%20NestJS%20%2B%20MongoDB%20%2B%20BullMQ-orange.svg" alt="Stack" /></a>
  <a href="#"><img src="https://img.shields.io/badge/formats-JS%20%7C%20APK%20%7C%20JAR%20%7C%20EXE%20%7C%20DEB%20%7C%20DMG-cyan.svg" alt="Formats" /></a>
  <a href="#"><img src="https://img.shields.io/badge/license-MIT-green.svg" alt="License" /></a>
</p>

> **AI-Powered Reverse-Engineering Documentation and Modernization Blueprint Platform.**

ReForge transforms complex software applications a user is authorized to inspect into **portable, evidence-backed, AI-agent-ready development blueprints**. It bridges the gap between raw reverse engineering static analysis and modern autonomous coding agents (Claude Code, Codex, Cursor).

---

## 🌟 Key Capabilities

- **🛡️ Multi-Format Safe Intake & Magic-Byte Inspection:** Zero-dependency static inspector protecting against path traversal (`../`), malicious symbolic links, null-byte exploits, and decompression bombs across **JavaScript/Electron ASAR, Android APK, Java JAR, Windows PE (.exe), Debian (.deb), and macOS DMG/.app bundles**.
- **⚙️ Asynchronous Task Processing:** Decoupled background task execution powered by **Redis** and **BullMQ** with strict state machine transition guards, concurrency limits, and idempotent job deduplication.
- **🔍 Multi-Engine Static Analysis (REA 6.9.0):** Modular adapter architecture dispatching specialized reverse engineering engines per format (DEX bytecode, JVM classes, PE COFF headers, Mach-O dylib resolutions, and JavaScript AST analysis).
- **🔬 Epistemic Rigor & Evidence Provenance:** Every finding is strictly classified by epistemic status: `observed` (proven with file/line evidence locators), `inferred` (high-confidence AST/structural deduction), `proposed` (modernization suggestions), or `unknown` (epistemic boundary).
- **📋 Canonical Blueprint Assembly & Validation:** Generates complete 13-document architectural specifications adhering to 30 validation rules (V-001 through V-030) ensuring zero orphan requirements and cycle-free dependency graphs.
- **🤖 Autonomous AI Agent Handoff Packages:** Generates deterministic developer packages containing `AGENTS.md`, `CLAUDE.md`, `00-START-HERE/FIRST-PROMPT.md`, `PHASE-PROMPTS.md`, and `IMPLEMENTATION-RULES.md` to safely direct coding agents without prompt injection risks.
- **📊 Live Interactive Progress Tracking:** Built-in task tracker with optimistic concurrency control, completion evidence validation, and progress retention across blueprint revisions.
- **📦 Verified Blueprint ZIP Export:** Standalone ZIP packaging with SHA-256 manifest checksums, path sanitization, and authenticated, tenant-isolated downloads.
- **🔒 Privacy, Tenant Isolation & Consent Guardrails:** Mandatory lawful-use authorization attestation on every submission, automated credential/token redaction, and strict external LLM opt-in (disabled by default).

---

## 📐 System Architecture

ReForge is architected as a modular TypeScript monorepo using pnpm workspaces:

```mermaid
flowchart TD
    subgraph Client["Frontend (React 19 + Vite)"]
        UI[Dashboard & Projects UI]
        Upload[Multi-Format Artifact Intake]
        Progress[SSE Job Tracker & Logs]
        Matrix[Capability Preflight Badges]
        DocsViewer[Blueprint & Doc Viewer]
        TaskTracker[Interactive Task Tracker]
    end

    subgraph API["Backend API (NestJS + Express)"]
        AuthG[Auth & Tenant Isolation Guard]
        ProjectsCtrl[Projects Controller]
        SourcesCtrl[Sources & Intake Controller]
        JobsCtrl[Jobs & SSE Controller]
        CapCtrl[Capabilities Controller]
        AnalysisCtrl[Investigation & Findings Review]
        BlueprintCtrl[Blueprint & Export Controller]
        TrackerCtrl[Progress Tracker Controller]
    end

    subgraph Subsystems["Queue & Processing Engine"]
        Redis[(Redis Unix Socket / Port 6379)]
        BullQueue[BullMQ 'analysis-jobs' Queue]
        Worker[Analysis Processor Worker]
        Dispatcher[Analysis Adapter Dispatcher]
        REA[REA CLI 6.9.0 Engine]
    end

    subgraph Storage["Persistence & Storage"]
        MongoDB[(MongoDB Database)]
        FileStore[Content-Addressed Storage storage/artifacts/sha256]
        ExportStore[ZIP Export Storage storage/exports/]
    end

    UI -->|HTTP / REST| API
    Progress -->|SSE Events /api/v1/.../events| JobsCtrl
    SourcesCtrl -->|Inspect Magic Bytes & Hash| FileStore
    SourcesCtrl -->|Metadata| MongoDB
    ProjectsCtrl -->|Persist| MongoDB
    JobsCtrl -->|Enqueue| BullQueue
    BullQueue --> Redis
    Worker -->|Consume| BullQueue
    Worker -->|Dispatch Format| Dispatcher
    Dispatcher -->|Static AST & Binary Analysis| REA
    Worker -->|Persist Evidence & Findings| MongoDB
    BlueprintCtrl -->|Assemble & Validate| MongoDB
    BlueprintCtrl -->|Package ZIP & Checksums| ExportStore
```

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite 6, TypeScript, Custom Dark Theme CSS Dashboard |
| **Backend** | Node.js (v22.23.5), NestJS 11, Express, Multer, Helmet |
| **Database** | MongoDB 7+, Mongoose (`@nestjs/mongoose`) |
| **Background Jobs** | Redis 7+, BullMQ 5 (`@nestjs/bullmq`) |
| **Analysis Engine** | REA (Reverse Engineer Anything) CLI v6.9.0 |
| **Shared Contracts** | Zod 3.24 (`@reforge/contracts`, `@reforge/core`) |
| **Testing** | Vitest 3, Supertest, `mongodb-memory-server` |
| **Monorepo Tooling** | pnpm workspaces (8 packages/apps) |

---

## 📁 Repository Layout

```text
ReForge/
├── client/                     # React 19 + Vite frontend application
│   ├── public/                 # Static assets (favicons, brand logo, icons)
│   ├── src/components/         # BlueprintDashboard, InvestigationDashboard, CapabilityBadge
│   ├── src/services/           # Typed API client and SSE stream consumer
│   └── src/__tests__/          # Vitest frontend API client unit tests
├── server/                     # Node.js + NestJS backend API
│   ├── src/auth/               # Authentication, password hashing, and AuthGuard
│   ├── src/projects/           # Project management and tenant isolation
│   ├── src/sources/            # ArchiveInspector, multi-format intake, CAS storage
│   ├── src/jobs/               # BullMQ queue, AnalysisProcessor worker, and SSE streams
│   ├── src/analysis/           # Multi-format analysis adapters & findings review
│   │   └── adapters/           # Electron, Android, Java, Windows, Linux, Apple adapters
│   ├── src/blueprint/          # Blueprint service, export service, progress tracker
│   └── test/                   # Comprehensive E2E, integration, security & perf suites
├── packages/
│   ├── contracts/              # Portable Zod schemas (Blueprints, Findings, Tasks, Policy)
│   ├── core/                   # Pure domain rules and state transition guards
│   ├── evidence/               # Evidence normalization and confidence validators
│   ├── docs-renderer/          # Blueprint to Markdown rendering engine
│   ├── blueprint/              # Canonical assembler and 30 validation rules
│   └── ai-provider/            # Pluggable AI provider abstraction (disabled by default)
├── docs/                       # Production architectural and security specifications
│   ├── ARCHITECTURE.md         # Detailed system and persistence design
│   ├── API.md                  # REST API contract and SSE event specification
│   ├── SECURITY.md             # Threat model, archive safety, and lawful-use attestation
│   ├── PERFORMANCE.md          # Benchmark measurements, latency baselines, and limits
│   ├── PHASE-7-MULTI-FORMAT... # Specification for APK, JAR, EXE, DEB, DMG intake
│   └── adr/                    # Architectural Decision Records (ADR-001 through 006)
├── fixtures/                   # Synthetic authorized application samples for testing
├── scripts/                    # Maintenance scripts (e.g., sync-indexes.ts)
├── AGENTS.md                   # Agent execution contract and engineering rules
├── MEMORY.md                   # Active verified engineering memory
└── package.json                # Root workspace configuration
```

---

## 🚀 Quickstart

### Prerequisites
- **Node.js:** `>=22.23.4` (verified with Node `v22.23.5`).
- **pnpm:** `v11.6.0+`.
- **Redis:** Redis Server installed (`/usr/bin/redis-server`).
- **REA CLI:** `rea@6.9.0` (`npm install -g rea@6.9.0`).

### 1. Installation
```bash
git clone https://github.com/organization/ReForge.git
cd ReForge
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

### 4. Start Development Services
Start Client, Server, and Background Jobs with a single command:
```bash
# Starts Client (Vite: 5173), Server (NestJS: 3000), and Background Jobs (BullMQ)
pnpm run dev
```

Alternatively, to run services in separate terminals:
```bash
# Start backend API & background processor (http://localhost:3000)
pnpm dev:server

# Start frontend dashboard (http://localhost:5173)
pnpm dev:client
```

---

## 🧪 Testing & Verification

ReForge enforces strict automated test coverage across contracts, domain logic, security constraints, and end-to-end integration:

```bash
# Run all automated test suites across the monorepo (260+ tests)
pnpm -r run test
```

### Test Suite Breakdown
- **Contracts Unit Tests (`@reforge/contracts`):** 25/25 tests validating Blueprint schema, circular dependency rejection, attestation verification, and multi-format schemas.
- **Evidence Normalization Tests (`@reforge/evidence`):** 6/6 tests validating AST evidence extraction, IPC/ContextBridge discovery, strict provenance verification, and epistemic boundaries.
- **Docs Renderer Tests (`@reforge/docs-renderer`):** 15/15 tests validating Markdown generation, sanitization, and table formatting.
- **Blueprint Assembler & Validator (`@reforge/blueprint`):** 22/22 tests validating canonical generation and rules V-001 through V-030.
- **AI Provider Consent Tests (`@reforge/ai-provider`):** 9/9 tests verifying external LLMs are disabled by default and require explicit consent.
- **Frontend API Client Suite (`@reforge/client`):** 29/29 tests validating typed contracts, token headers, error handling, and binary downloads.
- **Server Test Suite (`@reforge/server`):** 155+ unit & integration tests:
  - `auth.service.spec.ts` (13 tests)
  - `projects.service.spec.ts` (14 tests)
  - `jobs.service.spec.ts` (12 tests)
  - `archive-inspector.spec.ts` (32 tests — ZIP, APK, JAR, PE, DEB, DMG, ASAR, TAR)
  - `blueprint-export.service.spec.ts` (22 tests)
  - `progress-tracker.service.spec.ts` (17 tests)
  - `app.e2e-spec.ts` (17 tests)
  - `intake-and-jobs.e2e-spec.ts` (16 tests)
  - `investigation-engine.e2e-spec.ts` (13 tests)
  - `blueprint.e2e-spec.ts` (21 tests)
  - `phase6-integration.e2e-spec.ts` (19 tests)
  - `phase6-e2e-journey.e2e-spec.ts` (7 tests)
  - `security.e2e-spec.ts` (43 tests — Auth, Cross-Tenant Isolation, Bombs, Traversal)
  - `performance-and-reliability.e2e-spec.ts` (9 tests)

---

## 🔒 Security & Lawful-Use Boundaries

- **Static Analysis Only:** ReForge never executes submitted applications dynamically. All uploaded artifacts are treated strictly as untrusted data.
- **Multi-Format Archive Safety:** Pure-TypeScript `ArchiveInspector` validates ZIP central directories, ASAR header trees, PE headers, and `ar` archives before extraction.
- **Worker Isolation:** Process-level resource limits (memory, execution timeouts, output buffers) are strictly enforced with unprivileged ephemeral execution boundaries.
- **Lawful-Use Requirement:** Submissions require explicit user confirmation of lawful reverse-engineering purpose (`authorized_modernization`, `interoperability`, `security_audit`, or `educational_study`) and intellectual property disclaimers.

---

## 📚 Documentation Index

- [System Architecture](file:///home/rails/Work/Github-Repos/ReForge/docs/ARCHITECTURE.md)
- [REST API Specification](file:///home/rails/Work/Github-Repos/ReForge/docs/API.md)
- [Security & Threat Model](file:///home/rails/Work/Github-Repos/ReForge/docs/SECURITY.md)
- [Performance Baselines & Limits](file:///home/rails/Work/Github-Repos/ReForge/docs/PERFORMANCE.md)
- [Phase 7 Multi-Format Expansion Spec](file:///home/rails/Work/Github-Repos/ReForge/docs/PHASE-7-MULTI-FORMAT-APPLICATION-INTAKE.md)
- [Development & Contributing Guide](file:///home/rails/Work/Github-Repos/ReForge/docs/DEVELOPMENT.md)
- [Architectural Decision Records (ADRs)](file:///home/rails/Work/Github-Repos/ReForge/docs/adr/)

---

## 📄 License & Legal Notice

This project is licensed under the [MIT License](LICENSE).

**Legal Notice:** ReForge is designed exclusively for inspecting software that the operator has lawful authorization, permissions, or statutory rights (such as interoperability exceptions) to analyze. Reverse engineering does not convey rights to third-party intellectual property or proprietary assets.
