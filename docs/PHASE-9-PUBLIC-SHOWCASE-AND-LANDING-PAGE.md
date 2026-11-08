# Phase 9 Specification: Public Blueprint Showcase, Community Publishing & Modern Landing Page

**Goal:** Enable users to publish their reverse-engineered blueprints and architectural documentation with **Public Visibility** (`visibility: 'public'`), making them accessible as community showcase posts where anyone (authenticated users and unauthenticated guests) can explore, read documentation, and download the full blueprint ZIP package. Provide a modern, high-converting dark-mode **Landing Page** with isometric branding, interactive format badges, and live community blueprint exploration.

---

## 1. Executive Summary & Problem Statement

ReForge successfully extracts deterministic AST evidence, permissions, and architectural models from 10 distinct application formats (Android APK, Electron ASAR, Windows PE, Java JAR, Linux DEB, macOS DMG, etc.) and generates comprehensive modern development blueprints.

Currently, all projects and blueprints in ReForge are restricted to private user workspaces protected by `JwtAuthGuard`. However, users and development teams need the ability to:
1. **Publish Blueprints to a Public Showcase:** Showcase their modernization work, open-source architectures, and reverse-engineering findings as public community resources.
2. **Enable Frictionless Access:** Allow any developer or coding agent to view architectural documents (`ARCHITECTURE.md`, `FIRST-PROMPT.md`, `MIGRATION-PLAN.md`) and download complete blueprint ZIPs without requiring an account.
3. **Present a High-Converting Front Door:** Welcome prospective users, enterprise architects, and open-source contributors with a modern, cyberpunk/industrial dark-mode **Landing Page** featuring the official 3D isometric anvil branding, format capabilities, and live community blueprints.

**Phase 9 delivers Public Community Publishing & Modern Web Presence**:
- Project Visibility Model (`private` vs `public`) with one-click publishing and legal attestation confirmation.
- Unauthenticated Public API (`/api/v1/public/blueprints/*`) for listing, viewing documents, and downloading ZIP exports.
- Modern Landing Page with hero banner, 10-format capability explorer, core feature breakdown, and live public showcase.
- Interactive Public Document Viewer allowing browser preview of generated architecture docs with syntax highlighting and KaTeX rendering.

---

## 2. System Architecture & Public Access Flow

```
                                      Unauthenticated Visitors / Guests
                                                     │
                                      GET /          │ GET /api/v1/public/blueprints
                                                     ▼
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│                                   ReForge Landing Page                                      │
│  ┌───────────────────────┐  ┌─────────────────────────┐  ┌───────────────────────────────┐  │
│  │      Hero Banner      │  │  10 Supported Formats   │  │   Community Showcase Feed     │  │
│  │ (3D Anvil & CTAs)     │  │  (APK, JAR, EXE, etc.)  │  │ (Nainitaal Pizza Chain, etc.) │  │
│  └───────────────────────┘  └─────────────────────────┘  └───────────────┬───────────────┘  │
└──────────────────────────────────────────────────────────────────────────┼──────────────────┘
                                                                           │
                                                     ┌─────────────────────┴──────────────────┐
                                                     │ Public Document Viewer & ZIP Downloader│
                                                     └─────────────────────┬──────────────────┘
                                                                           │
                                           ┌───────────────────────────────┴──────────────────┐
                                           │                                                  │
                                           ▼                                                  ▼
                        GET /api/v1/public/blueprints/:id/documents/*     GET /api/v1/public/blueprints/:id/download
                                           │                                                  │
                                           ▼                                                  ▼
┌─────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                           ReForge Backend Server                                            │
│                                                                                                             │
│  ┌───────────────────────────────┐   ┌──────────────────────────────┐   ┌────────────────────────────────┐  │
│  │   PublicBlueprintController   │   │     Public Project Guard     │   │      Dynamic Zip Streamer      │  │
│  │ (Unauthenticated Public API)  │   │   (visibility === 'public')  │   │  (ZipWriter / Stored Export)   │  │
│  └───────────────────────────────┘   └──────────────────────────────┘   └────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Subphase Breakdown

### Subphase 9.1: Public Showcase Data Contracts & Schema Extension
- Extend Mongoose `ProjectSchema` (`server/src/projects/schemas/project.schema.ts`):
  - Update `visibility` enum: `['private', 'public']` (default: `'private'`).
  - Add compound index: `{ visibility: 1, status: 1, updatedAt: -1 }` for high-throughput public showcase queries.
- Update `CreateProjectDto` and `UpdateProjectDto` in `ProjectsService`:
  - Add optional `visibility?: 'private' | 'public'`.
  - Add `findPublicById(projectId: string): Promise<ProjectDocument>`.
  - Add `listPublicProjects(filter?: PublicFilter): Promise<ProjectDocument[]>`.
- Update `@reforge/contracts`:
  - Define `PublicBlueprintSummarySchema` and `PublicBlueprintDetailSchema` with Zod validation.

### Subphase 9.2: Backend Public Blueprint Controller & Unauthenticated Endpoints
- Implement `PublicBlueprintController` (`server/src/blueprint/public-blueprint.controller.ts`):
  - Do not apply `AuthGuard` or `JwtAuthGuard` (fully public, unauthenticated).
  - `GET /api/v1/public/blueprints`:
    - Queries public active projects that have at least one generated blueprint.
    - Returns summary cards: project name, slug, description, intendedUse, proposedStack, targetStack, findings counts (observed vs inferred), latest revision, and generatedAt timestamp.
  - `GET /api/v1/public/blueprints/:projectId`:
    - Returns public project metadata, target stack recommendation, and table of contents (manifest of all generated documents).
  - `GET /api/v1/public/blueprints/:projectId/documents`:
    - Returns array of document paths (`ARCHITECTURE.md`, `FIRST-PROMPT.md`, `MIGRATION-PLAN.md`, `DATA-FLOW.md`, etc.).
  - `GET /api/v1/public/blueprints/:projectId/documents/*`:
    - Returns rendered markdown document content.
    - Security boundary: strictly prevents path traversal (`..` or absolute paths); only documents rendered by `@reforge/docs-renderer` are accessible.
  - `GET /api/v1/public/blueprints/:projectId/download`:
    - Downloads the blueprint ZIP package.
    - Checks for an existing completed export file; if present, streams it with `Content-Type: application/zip` and `Content-Disposition: attachment; filename="reforge-blueprint-<slug>.zip"`.
    - If no export exists yet, dynamically generates the bundle using `renderAllDocuments(blueprint)` and `ZipWriter` on-the-fly and streams it.
- Register `PublicBlueprintController` in `server/src/blueprint/blueprint.module.ts`.

### Subphase 9.3: Modern Dark-Mode Landing Page
- Build `client/src/components/LandingPage.tsx`:
  - Visual aesthetic: Cyberpunk / Industrial Dark-Mode with cyan/blue accents and subtle grid glow.
  - **Sticky Header:**
    - Logo mark (`/reforge-logo.svg`) and typography lockup.
    - Navigation anchors: "Showcase", "Capabilities", "Formats", "Docs".
    - Primary CTA: "Launch Console" / "Sign In" button opening authentication view.
  - **Hero Section:**
    - Ambient glow container with official widescreen banner (`/reforge-banner.png`).
    - Status pill: `v6.9 AST Engine Ready` • `Zero Host Execution Sandbox` • `10 Binary Formats`.
    - Bold headline: "Transform Legacy Binaries into Modern Blueprint Architectures."
    - Subtitle: "Ingest Android APKs, Electron ASARs, Windows EXEs, Java JARs, Linux DEBs, and macOS DMGs into clean, evidence-backed AST models. Generate complete development roadmaps, migration specs, and coding-agent prompts with intelligent AI."
    - Call-to-action buttons: "🚀 Launch Workspace", "🌐 Explore Public Showcase", "📖 Read Documentation".
  - **Interactive 10-Format Capability Explorer:**
    - Interactive format cards: Android APK (`.apk`), Electron (`.asar`), Windows PE (`.exe`), Java JAR (`.jar`), Linux Debian (`.deb`), macOS DMG (`.dmg`), ELF Binary, JS Bundle, ZIP, TAR.
    - Displays extracted evidence kinds (AXML StringPool, Dex bytecode, PE sections, Spring JPA, Debian control, Mach-O plist).
  - **Core Architectural Pillars:**
    - 1. *Deterministic Binary AST Engine:* Pure-TypeScript static binary extractors with zero-host execution safety.
    - 2. *Epistemic Rigor:* Strict classification of Observed (proven bytecode locators) vs Inferred vs Unknown boundaries.
    - 3. *Universal AI Provider Engine:* Automatic detection of NVIDIA NIM (`nvapi-`), OpenAI, Claude, Gemini, Groq, and Ollama.
    - 4. *Autonomous Agent Handoff:* Auto-generates `FIRST-PROMPT.md` and dependency-ordered `TASKS.md` for Claude Code, Codex, and Gemini.

### Subphase 9.4: Live Community Showcase Grid & Interactive Document Viewer
- Integrate public showcase cards into `LandingPage.tsx`:
  - Grid of published public projects (e.g. Nainitaal Pizza Chain, Modernized Inventory Desktop).
  - Cards feature source format badge, target stack pills (e.g. `Android APK -> Rails + Postgres`), findings counter (`88 Findings • 87 Observed`), and last updated date.
  - "Read Documentation" button: opens a sleek, responsive document viewer modal:
    - Left column: Document tree navigation (`README.md`, `ARCHITECTURE.md`, `FIRST-PROMPT.md`, `PHASES-AND-TASKS.md`, `DATA-FLOW.md`, `TEST-STRATEGY.md`).
    - Right column: Rendered markdown preview with code block syntax highlighting and copy-to-clipboard.
  - "Download Blueprint ZIP" button: one-click direct download of the full blueprint package without authentication.

### Subphase 9.5: In-App Publishing Workflow & Visibility Management
- In `client/src/App.tsx` and `client/src/components/InvestigationDashboard.tsx`:
  - Add a **Visibility Switch** in project settings / header:
    - Status badge: `🔒 Private Workspace` vs `🌐 Public Showcase`.
    - Toggle action: "Publish to Showcase" / "Make Private".
  - Publishing Confirmation Modal:
    - Reminds user that public blueprints are visible to all visitors.
    - Displays Lawful Use & Authorization Attestation confirmation.
    - Provides instant "Copy Public Showcase Link" (`/showcase?project=<id>`).
  - Top Navbar integration:
    - Add a persistent "Showcase" tab in the top navigation so logged-in users can switch between their private projects and public community blueprints anytime.

### Subphase 9.6: Automated Testing & Security Verification
- Author `server/test/public-blueprint.e2e-spec.ts`:
  - Test 1: Anonymous GET `/api/v1/public/blueprints` returns only public projects, excluding private or tombstoned projects.
  - Test 2: Anonymous GET `/api/v1/public/blueprints/:projectId` returns full blueprint summary for public project.
  - Test 3: Anonymous GET `/api/v1/public/blueprints/:projectId` returns 404 for private project.
  - Test 4: Anonymous GET `/api/v1/public/blueprints/:projectId/documents/README.md` returns rendered markdown content.
  - Test 5: Anonymous GET `/api/v1/public/blueprints/:projectId/documents/../../etc/passwd` correctly rejects path traversal with 400/404.
  - Test 6: Anonymous GET `/api/v1/public/blueprints/:projectId/download` downloads valid ZIP file with correct zip headers.
  - Test 7: Owner can update project visibility between `private` and `public` via `PATCH /api/v1/projects/:id`.
- Client tests:
  - Verify `LandingPage` renders hero, formats list, and showcase cards.
  - Verify document viewer opens and displays markdown content.

---

## 4. Acceptance Criteria & Definition of Done

- [ ] `ProjectSchema` supports `visibility: 'private' | 'public'` with compound index `{ visibility: 1, status: 1, updatedAt: -1 }`.
- [ ] `PublicBlueprintController` allows unauthenticated access to public project blueprints, documents, and ZIP downloads.
- [ ] Private projects are strictly guarded and return 404/403 to unauthenticated requests.
- [ ] Path traversal attacks against public document endpoints are blocked.
- [ ] Landing page renders with official ReForge branding, hero banner, interactive 10-format capability explorer, and community showcase feed.
- [ ] Community showcase allows one-click preview of rendered blueprint docs and 1-click download of the complete blueprint ZIP archive.
- [ ] Project owners can easily toggle visibility between `private` and `public` with attestation confirmation.
- [ ] All tests pass without regressions (`pnpm -r test`).
