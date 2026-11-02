# ADR-004: Lawful Use, Privacy Policy, Retention, and AI Consent Contract

- **Status:** Accepted
- **Date:** 2026-11-17
- **Author:** ReForge Engineering

## Context
ReForge processes proprietary and user-submitted software artifacts to generate development specifications. To ensure strict compliance with lawful use, confidentiality, intellectual property boundaries, and user privacy, we establish clear contractual rules governing authorization, data retention, secret redaction, and external AI usage.

## Decisions

### 1. Mandatory Authorization Attestation
Before any artifact can be queued for investigation, the user must provide an affirmative attestation:
- `acknowledgedLawfulUse`: Assertion that the inspection is lawful.
- `rightsHolderDeclaration`: Declaration that the requester is the rights holder, authorized licensee, or explicitly permitted by law (e.g. interoperability, security evaluation).
- `ipOwnershipAcknowledged`: Clear acknowledgement that analyzing reference software conveys no intellectual property rights or ownership of third-party assets, trademarks, or code.
- `intendedPurpose`: Classified as `interoperability`, `security_audit`, `authorized_modernization`, or `educational_study`.

### 2. External AI & LLM Opt-in Policy
- **Disabled by Default:** ReForge operates strictly offline and deterministically by default. No uploaded code, raw evidence, or generated findings are transmitted to third-party model providers without active, informed consent.
- **Explicit Consent Contract (`ModelConsentSchema`):**
  - Requires timestamped opt-in (`consentGrantedAt`).
  - Explicit provider allowlist selection.
  - Acknowledgment of redaction rules.
- **Deterministic Offline Fallback:** If an LLM provider is unavailable or external AI is not consented to, ReForge's document generator produces a structured, deterministic Markdown blueprint without external AI calls.

### 3. Redaction and Sensitive Data Filtering
- Before any telemetry or consented model prompt dispatch, text passes through `redactSensitiveData()`, which strips:
  - Authorization Bearer tokens.
  - Cloud provider credentials (AWS access keys, etc.).
  - Embedded private cryptographic keys.
  - Password and API secret strings.
- Raw binaries, decompiled source trees, and proprietary image/font assets are NEVER sent to LLMs or included in blueprint exports.

### 4. Retention & Deletion Policy
- **Raw Uploads & Working Scratch:** Ephemeral scratch spaces are purged immediately upon job completion or termination.
- **Raw Artifact Retention:** Retained in private object storage for a configurable window (default: 30 days) before automatic lifecycle deletion, unless deleted earlier by user project deletion.
- **Project Tombstoning & Cascading Deletion:** User project deletion immediately renders all project data inaccessible and triggers an asynchronous purge of all MongoDB documents and object storage blobs.

## Consequences
- Every API endpoint handling uploads or scheduling jobs enforces the authorization attestation.
- Model adapters throw `MODEL_CONSENT_REQUIRED` if dispatch is attempted without an explicit consent record.
