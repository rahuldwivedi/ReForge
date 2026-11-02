# ADR-005: Safe Intake Validation & Asynchronous Queue Architecture

- **Status:** Accepted
- **Date:** 2026-11-17
- **Author:** ReForge Engineering

## Context
ReForge allows users to submit application archives (ZIP, TAR, Electron ASAR, JavaScript bundles) for reverse-engineering investigation. Handling user-supplied archives poses significant security risks (path traversal, symlink exploitation, decompression bombs) and long-running execution risks (API server blocking, process crashes).

## Decisions

### 1. Zero-Dependency Archive Inspector
- Archive validation is implemented in pure TypeScript/Node.js (`ArchiveInspector`) without external native or C++ parsing dependencies.
- Magic bytes detection differentiates actual file formats (ZIP: `PK\x03\x04`, TAR: `ustar`, ASAR: UInt32LE header format, JS: clean UTF-8 text).
- Rejects entries with path traversal components (`..`, leading `/`, null bytes `\0`).
- Rejects entries flagged as symbolic links (ZIP: Unix attribute `0o120000`, TAR: typeflag `'2'`, ASAR: `"link": "..."`).
- Caps maximum uncompressed size to 250MB and maximum compression ratio to 100:1 to prevent decompression bombs.

### 2. Content-Addressed Storage
- Validated artifacts are hashed with SHA-256 and moved to `storage/artifacts/<sha256>`.
- Artifacts are stored outside public web roots and isolated by user/project permissions.

### 3. Redis & BullMQ Asynchronous Processing
- Background processing is decoupled from the NestJS HTTP request loop using BullMQ (`'analysis-jobs'` queue).
- For local and isolated testing environments, Redis connects over a Unix domain socket (`storage/redis.sock`), removing the need for external open TCP ports or network bypasses.
- Job submissions require an `idempotencyKey` backed by a MongoDB compound unique index `{ projectId: 1, idempotencyKey: 1 }`. Duplicate submissions return the existing job.
- Job state transitions are strictly validated using `@reforge/core` state machine guards (`canTransitionJob`).

## Consequences
- The API server remains responsive while long-running preflight checks and analysis jobs run in worker threads.
- Malicious archive payloads are rejected at intake before any storage or worker execution occurs.
- Safe job cancellation and live Server-Sent Events (SSE) progress streams are available to frontend clients.
