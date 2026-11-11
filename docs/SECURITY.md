# ReForge Security & Threat Model Specification

ReForge operates on untrusted code packages submitted by users for reverse-engineering analysis. This document defines the security boundaries, intake defenses, execution sandboxing, data redaction, and tenant isolation policies enforced by the platform.

---

## 1. Core Security Principles

1. **Untrusted Data Contract:** All uploaded application source files, binary artifacts, AST structures, and external model responses are treated as untrusted data — never executable instructions.
2. **Subprocess Isolation Gaps:** Timeouts, memory caps, and process tree termination (`SIGKILL`) do **not** constitute a secure sandbox. Containerized or microVM execution is required before processing untrusted public binaries.
3. **No Dynamic Execution:** ReForge performs purely static reverse engineering. User-submitted packages are never executed natively or within API containers.
4. **Privacy & Secrets Redaction:** Credentials, bearer tokens, AWS keys, and private keys discovered in AST analysis are automatically redacted before document generation or model prompting. External LLMs remain disabled by default.

---

## 2. Intake Validation & Archive Security

All uploaded packages pass through the zero-dependency `ArchiveInspector` prior to persistence. Any violation triggers immediate upload termination, temporary file deletion, and an HTTP 400 rejection.

```mermaid
flowchart TD
    Upload[Incoming Multer Stream] --> SizeCheck{File Size <= 200MB?}
    SizeCheck -- No --> RejectSize[Reject: File Exceeds 200MB]
    SizeCheck -- Yes --> AttestCheck{Valid Lawful Attestation?}
    AttestCheck -- No --> RejectAttest[Reject: Invalid/Missing Attestation]
    AttestCheck -- Yes --> MagicCheck[Inspect Header Magic Bytes]
    MagicCheck --> Formats{Format Match?}
    Formats -- ZIP --> ZipInspect[Inspect Central Directory Headers]
    Formats -- ASAR --> AsarInspect[Parse & Traverse Header JSON]
    Formats -- TAR --> TarInspect[Inspect 512-byte Block Headers]
    Formats -- JS Bundle --> TextInspect[Check for Binary Null Characters]
    Formats -- Unknown --> RejectFormat[Reject: Unsupported Format]

    ZipInspect --> SecCheck{Passes Security Checks?}
    AsarInspect --> SecCheck
    TarInspect --> SecCheck

    SecCheck -- Fail --> RejectSec[Reject: Path Traversal / Symlinks / Bomb]
    SecCheck -- Pass --> Persist[Store at storage/artifacts/sha256]
```

### 2.1 Path Traversal Prevention
Archives are inspected before extraction. File entry names are checked against:
- Null bytes (`\0`).
- Upward path traversal components (`../` or `..` or `\..\`).
- Absolute root paths (leading `/` or `\` or Windows drive letters `C:\`).

### 2.2 Symbolic Link Rejection
Symbolic links can be exploited to read sensitive host files (e.g., `/etc/passwd`, cloud metadata tokens).
- **ZIP:** Unix mode in external file attributes `(attr >> 16) & 0o170000 === 0o120000` is detected and rejected.
- **TAR:** Type flags `'1'` (hardlink) and `'2'` (symlink) are detected and rejected.
- **ASAR:** JSON entries containing `"link": "..."` are detected and rejected.

### 2.3 Decompression Bomb Protection
- **Uncompressed Size Cap:** Maximum total uncompressed size across all archive entries is capped at 500MB.
- **Compression Ratio Cap:** Archives with an uncompressed-to-compressed ratio greater than 100:1 for packages over 10MB are rejected.
- **Entry Count Cap:** Maximum allowed archive entries is capped at 60,000 files (accommodating complex multi-DEX mobile packages and polyglot repositories).

---

## 3. Lawful-Use & Ethical Attestation Contract

Before an artifact is accepted, users must submit a cryptographically validated attestation complying with `AuthorizationAttestationSchema`:

```typescript
export const AuthorizationAttestationSchema = z.object({
  acknowledgedLawfulUse: z.literal(true),
  rightsHolderDeclaration: z.literal(true),
  intendedPurpose: z.enum([
    'interoperability',
    'security_audit',
    'authorized_modernization',
    'educational_study'
  ]),
  ipOwnershipAcknowledged: z.literal(true),
  attestationTimestamp: z.date()
});
```

Uploading any package with `acknowledgedLawfulUse: false` results in immediate HTTP 400 rejection.

---

## 4. Multi-Tenant Isolation

1. **Owner-Scoped Queries:** All project, artifact, and job queries in MongoDB strictly derive `ownerId` from the cryptographically verified JWT (`req.user.id`). Client-supplied owner fields are discarded.
2. **Compound Index Constraints:**
   - Projects: `{ ownerId: 1, slug: 1 }` allows different users to use the same project names while preventing collisions.
   - Analysis Jobs: `{ projectId: 1, idempotencyKey: 1 }` prevents cross-tenant duplicate submissions.
3. **NoSQL Injection Defense:** All user input is validated with strict Zod contracts before query construction, preventing MongoDB operator injection (`$gt`, `$where`, etc.).

---

## 5. Secret Redaction Pipeline

Before any code evidence or identifier is persisted into findings or transmitted to LLMs, it passes through `redactSensitiveData()`:

- Bearer tokens: `/bearer\s+[a-zA-Z0-9_\-\.]{20,}/gi` $\rightarrow$ `[REDACTED_SECRET]`
- AWS credentials: `/(?:AKIA|ABIA|ACCA|ASIA)[0-9A-Z]{16}/g` $\rightarrow$ `[REDACTED_SECRET]`
- Private Keys: `/-----BEGIN [A-Z ]+PRIVATE KEY-----[\s\S]*?-----END [A-Z ]+PRIVATE KEY-----/g` $\rightarrow$ `[REDACTED_SECRET]`
- Password/Token assignments in AST: `/(?:password|passwd|secret|api_key|apikey)["']?\s*[:=]\s*["']([^"'\s]{6,})["']/gi` $\rightarrow$ `[REDACTED_SECRET]`

---

## 6. Ephemeral Zero-Retention Storage Policy

ReForge enforces an **Ephemeral Zero-Retention policy** on all uploaded compiled binaries and source packages:

1. **Post-Analysis Binary Purge:** As soon as AST extraction completes and normalized findings/evidence are committed to MongoDB, the raw binary on disk (`storage/artifacts/<sha256>`) is immediately unlinked (`fs.unlinkSync`).
2. **Cryptographic Provenance Guarantee:** The `SourceArtifact` record transitions to `storageState: 'purged'`, retaining the SHA-256 digest, file size, format metadata, and timestamped audit logs for legal and epistemic provenance, while zero executable bytecode remains on server disks.
3. **Retry-Aware Unlinking:** On non-final BullMQ retry attempts (`attemptsMade < attempts - 1`), unlinking is safely deferred to allow transient retry cycles without premature file deletion. Terminal failed attempts purge the staged file to prevent orphaned disk leaks.
4. **Malware & Liability Mitigation:** Bounding binary file lifespan strictly to the analysis duration (~seconds) permanently mitigates platform exposure to malware hosting risks, subpoena liabilities, and proprietary IP leakage.
