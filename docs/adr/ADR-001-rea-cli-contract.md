# ADR-001: REA CLI Execution Contract & Baseline Verification

- **Status:** Accepted
- **Date:** 2026-11-17
- **Author:** ReForge Engineering

## Context
ReForge uses REA (Reverse Engineer Anything) as its underlying static investigation engine for JavaScript and Electron applications. We need to verify real REA execution, machine-readable outputs, flag contracts, and runtime requirements on an authorized first-party fixture before designing integration adapters.

## Verification & Observed Facts
1. **Tool Version:** `rea@6.9.0`.
2. **Runtime Engine Requirement:** Node.js `>=22.23.4`, `24.x (>=24.22.1)`, or `26.12.1+`. Tested and validated under Node.js `22.23.5`.
3. **Verified Command:**
   ```bash
   rea analyze-javascript-application <path> --detail summary --evidence_output <file.json> --format json
   ```
4. **Output Format:**
   - On stdout, REA emits line-delimited progress JSON objects (`{"rea_progress": ...}`) during execution.
   - When `--evidence_output <path>` is passed with `--detail summary`, REA saves the full canonical Evidence Bundle (JSON) to the specified path without terminal truncation.
   - The Evidence Bundle contains `records[0].normalized_result.graph` with nodes (`ipc-channel`, `ipc-handler`, `context-bridge-api`, `browser-window`, `electron-main`, `electron-preload`, `electron-renderer`) and edges.
5. **Fixture Execution Results:**
   - Fixture: `fixtures/synthetic-electron-app` (5 files: `package.json`, `index.html`, `main.js`, `preload.js`, `renderer.js`).
   - Channels detected: `app:ping`, `notes:list`.
   - ContextBridge members detected: `api.ping`, `api.listNotes`.
   - Exact source ranges, SHA-256 digests, and AST locations were extracted.

## Limitations & Gaps
- REA performs static analysis; reachability, runtime execution, and dynamic properties are unproven (`confidence: derived`).
- Standard stdout mixes progress events with JSON envelopes; workers must either redirect `--evidence_output` to a file or stream line-by-line filtering `rea_progress`.

## Consequences
- Analysis workers will invoke pinned REA via child process with `--evidence_output` pointed to ephemeral scratch space.
- The raw evidence bundle is uploaded to object storage directly; normalized findings reference specific node and observation IDs.
