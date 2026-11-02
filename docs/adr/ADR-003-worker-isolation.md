# ADR-003: Worker Security & Container/VM Isolation Requirements

- **Status:** Accepted
- **Date:** 2026-11-17
- **Author:** ReForge Engineering

## Context
ReForge ingests and investigates applications that may contain hostile JavaScript, obfuscated native code, or malicious payloads. In task T-003, we implemented and verified subprocess controls (wall-clock timeouts, bounded stdout/stderr buffers, process tree termination, and temporary scratch directory cleanup).
However, **process controls alone do not constitute a security sandbox**. A hostile process running on the host could still read environment variables, scan the local network, access host filesystems, or exploit kernel vulnerabilities.

## Core Security Decision: Multi-Tier Isolation

### 1. Subprocess Controls (Baseline Resource Protection)
- **Timeouts:** Hard wall-clock execution deadlines (e.g. 5 minutes max per source).
- **Process Trees:** Spawn with `detached: true` to allocate a distinct process group (`-pid`), ensuring `SIGTERM` followed by `SIGKILL` reaps all child processes.
- **Output Bounds:** Streamed stdout/stderr capture capped at 20MB max; output exceeding limits triggers automatic process termination.
- **Scratch Disposability:** Ephemeral working directories created under `/tmp/reforge-scratch-*` and deleted in `finally` blocks.

### 2. Mandatory Container & Environment Boundaries (Untrusted Uploads)
Before accepting arbitrary third-party uploads in production:
1. **No Host Execution:** Uploaded applications and REA analyzers MUST NEVER run directly on the host API process or VM host.
2. **Dedicated Analysis Worker Containers:**
   - Rootless execution (`USER nonroot:nonroot`, UID `10001`).
   - `no-new-privileges: true` flag enforced.
   - Dropped Linux capabilities (`cap_drop: ["ALL"]`).
   - Read-only root filesystem (`read_only: true`) with only a bounded `tmpfs` mounted at `/tmp`.
   - Seccomp and AppArmor profiles enabled.
3. **Network Isolation:**
   - Outbound internet access disabled by default (`network_mode: none` or internal proxy allowlist).
   - Analysis containers cannot reach internal cloud metadata endpoints (`169.254.169.254`), application MongoDB, Redis, or object storage credentials.
4. **Mount Isolation:**
   - The target source artifact is mounted **read-only** (`:ro`).
   - Docker socket (`/var/run/docker.sock`) is NEVER mounted inside any worker.
5. **GVisor / MicroVM Consideration:**
   - For multi-tenant public SaaS environments, container engines should use gVisor (`runsc`) or microVMs (Firecracker) to provide true hardware-assisted or kernel-intercept virtualization.

## Consequences
- Subprocess controls provide safe lifecycle and resource management for trusted and synthetic tests.
- Containerized workers (Phase 2 and Phase 3) will be built with the above isolation specifications before public intake is activated.
