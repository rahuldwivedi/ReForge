# ADR-006: REA Investigation Engine & Evidence Normalization

- **Status:** Accepted
- **Date:** 2026-11-17
- **Author:** ReForge Engineering

## Context
ReForge integrates with REA (Reverse Engineer Anything) v6.9.0 to perform static AST reverse engineering on authorized JavaScript and Electron applications. The raw output produced by REA is an unstructured or specialized JSON bundle detailing AST nodes, import graphs, and detected IPC/API channels. ReForge requires a deterministic, evidence-traceable, and epistemically categorized data model to support trustworthy human review and downstream AI blueprint generation without fabrication.

## Decisions

### 1. Dedicated REA Adapter (`REAAdapter`)
- An implementation of the `AnalysisAdapter` interface (`server/src/analysis/rea.adapter.ts`).
- Executes REA via subprocess (`node /home/rails/.nvm/versions/node/v22.22.2/bin/rea analyze-javascript-application ...`) using verified Node.js 22.23.5.
- Handles target preparation safely: ZIP files are extracted into isolated ephemeral scratch directories using `ArchiveInspector` path validation before analysis.
- Enforces execution limits:
  - Configurable timeouts (default 60s) triggering process tree `SIGKILL`.
  - Stdout/stderr buffers bounded to 20MB / 5MB to prevent memory exhaustion.
  - AbortSignal support with pre-spawn check and immediate child process cleanup upon cancellation.
  - Scratch directory cleanup in `finally` blocks.

### 2. Evidence Normalization & Epistemic Boundaries (`@reforge/evidence`)
- Raw REA output is normalized into canonical Zod-validated `EvidenceRecord` and `Finding` structures.
- **Strict Provenance:** Every `observed` finding is strictly bound to one or more `evidenceId` records containing exact file locators (`startLine`, `endLine`, `snippet`). The `@reforge/contracts` schema rejects any `observed` finding lacking evidence.
- **Epistemic Classifications:**
  - `observed`: Explicit facts proven by AST static analysis (e.g., registered IPC channels `notes:list`, ContextBridge exposed APIs `api.listNotes`).
  - `inferred`: Deductions derived from component relationships with stated confidence and rationale.
  - `unknown`: Explicit recording of epistemic boundaries (e.g., runtime dynamic reachability and network availability cannot be proven statically).
  - `proposed`: Architectural modernization recommendations (kept strictly distinct from observed facts).

### 3. Dual Storage Architecture
- Large raw REA evidence JSON files are stored in `storage/evidence/<jobId>.json` outside the database to prevent MongoDB document bloat.
- Structured, queryable metadata and normalized findings are persisted in MongoDB collections:
  - `evidence_records`: Compound unique index `{ projectId: 1, evidenceId: 1 }`.
  - `findings`: Compound unique index `{ projectId: 1, findingId: 1 }` and filter index `{ projectId: 1, category: 1, epistemicStatus: 1 }`.

### 4. Human-in-the-Loop Review Workflow
- Endpoints allow reviewers to review findings (`/api/v1/projects/:id/findings/:findingId/review`):
  - State transitions: `unreviewed` -> `accepted` | `flagged` | `rejected`.
  - Notes and corrections are recorded separately from observed evidence.
  - Original AST evidence is immutable; human corrections append review notes rather than overwriting verified code facts.

## Consequences
- Full traceability: Every claim in future blueprints can be traced back to exact line numbers in original source files.
- Safe analysis: Execution is bounded and isolated, preventing malicious or oversized inputs from stalling the system.
- Epistemic rigor: Static limitations are explicitly stated as `unknown` findings rather than hallucinated as facts.
