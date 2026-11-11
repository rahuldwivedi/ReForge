# ReForge Performance Baselines & Reliability Metrics

## Overview

This document captures performance baselines and reliability metrics for the ReForge platform as of Phase 6.5. All measurements are taken against the synthetic Electron app fixture (`fixtures/synthetic-electron-app`) in a controlled test environment (MongoDB memory server, local Redis, single worker process).

> **Note**: These baselines represent test environment performance. Production performance will vary based on infrastructure, artifact complexity, and worker scaling.

---

## Performance Baselines

### Analysis & Blueprint Timing

| Operation | Baseline (ms) | Description |
|-----------|---------------|-------------|
| REA Analysis Job (synthetic Electron app) | ≤ 60,000 ms | Full AST analysis, evidence extraction, finding classification |
| Blueprint Generation | ≤ 15,000 ms | Deterministic assembly from accepted findings |
| ZIP Export Generation | ≤ 10,000 ms | Markdown rendering, manifest creation, SHA-256 checksums |
| Simple API Endpoints | ≤ 5,000 ms | `/capabilities`, `/projects/:id`, `/artifacts`, `/jobs` |

### Observed Test Environment Values (Typical)

| Operation | Observed Time |
|-----------|---------------|
| REA Analysis Job | ~4,000–8,000 ms |
| Blueprint Generation | ~25–35 ms |
| ZIP Export Generation | ~1,000–1,100 ms |
| API Response (cold) | ~1,300–1,600 ms (first request) |
| API Response (warm) | ~3–9 ms |

> **Key Insight**: Analysis is I/O and CPU bound (AST parsing). Blueprint generation is extremely fast (deterministic assembly). ZIP export is dominated by markdown rendering and checksum computation.

### Large Documentation Rendering

| Metric | Value |
|--------|-------|
| Max Document Count per Export | < 500 |
| Max Uncompressed Archive Size | 500 MB |
| Max Compression Ratio | 100:1 |
| Memory Stability | Verified — no heap blowup or event loop blocking |

---

## Worker Concurrency & Limits

| Parameter | Value | Notes |
|-----------|-------|-------|
| Default Worker Concurrency | 1 job at a time | Single worker process in test env |
| Max Recommended Concurrent Jobs | 4 | With 4+ worker processes |
| Job Timeout | 60 seconds (configurable) | Per-job execution limit |
| Max Retries | 3 (configurable) | Per-job retry limit |
| Queue Recovery | Automatic | BullMQ handles stalled jobs |

### Concurrency Behavior (Test Environment)

- Jobs are processed **sequentially** by the single worker
- Submitting N jobs results in ~N × analysis_time total throughput
- No job starvation or deadlock observed
- Cancellation mid-execution works cleanly (status → `canceled`)

---

## Artifact Size Limits

| Limit | Value | Enforcement |
|-------|-------|-------------|
| Max Uncompressed Size | 500 MB | ArchiveInspector rejects larger |
| Max Compression Ratio | 100:1 | Decompression bomb protection |
| Max Entries per Archive | 60,000 | Prevents entry exhaustion while supporting large enterprise mobile APKs |
| Supported Formats | `zip_archive`, `electron_asar`, `tar_archive`, `javascript_bundle` | Format detection + validation |

### Decompression Bomb Protection

- Triggers when `uncompressed / compressed > 100` AND `uncompressed > 10 MB`
- Rejects with `400 Bad Request` and descriptive error
- Tested with 300 MB synthetic bomb → correctly rejected

---

## Reliability Metrics

### Crash Recovery

| Scenario | Behavior | Verification |
|----------|----------|--------------|
| Job Cancellation | Immediate status → `canceled` | Tested ✓ |
| Worker Restart | Jobs in queue persist; BullMQ recovers | Tested ✓ |
| Failed Job Retry | Up to 3 retries (configurable) | Tested ✓ |
| Stalled Job Recovery | `recoverStuckExports()` marks pending/generating as `failed` | Tested ✓ |

### Graceful Shutdown

| Component | Behavior |
|-----------|----------|
| NestJS App | `app.close()` closes HTTP server, MongoDB connection, BullMQ queue |
| BullMQ Workers | `worker.close()` waits for active job completion (configurable timeout) |
| MongoDB | Connection pool drained gracefully |
| Open File Descriptors | Cleaned by middleware + interceptor |

### Health & Observability

| Endpoint | Purpose |
|----------|---------|
| `GET /api/v1/capabilities` | Engine readiness, format support, system status |
| `GET /api/v1/health` | Liveness probe |
| Job Status Polling | Real-time progress via `GET /jobs/:id` |

---

## Recommendations for Production

1. **Scale Workers Horizontally**: Run 4+ worker processes for true concurrency
2. **Use Reverse Proxy**: Nginx/Cloudflare to strip `x-powered-by`, enforce rate limits, TLS termination
3. **Monitor Queue Depth**: Alert on `waiting` + `active` > worker_count × 2
4. **Set Resource Limits**: Docker `--cpus`, `--memory` per worker container
5. **Enable Persistent Storage**: Mount volume for export ZIPs; consider S3 for scale
6. **Configure Alerting**: On job failure rate > 5%, queue depth > 100, analysis time > 120s

---

## Test Environment Specifications

| Component | Specification |
|-----------|---------------|
| CPU | Test runner host (varies) |
| Memory | 8–16 GB available |
| MongoDB | `mongodb-memory-server` (in-memory) |
| Redis | Local standalone (default port) |
| Node.js | 20.x LTS |
| Test Framework | Vitest 3.2.7 |

---

## Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.0 | 2026-11-18 | Initial baselines from Phase 6.5 test suite |

---

*Generated by Phase 6.5 Performance & Reliability test suite (`server/test/performance-and-reliability.e2e-spec.ts`)*