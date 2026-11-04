# ReForge — Observability & Production Operations Guide

This document describes the observability architecture, telemetry contracts, health check probes, structured logging standards, and troubleshooting procedures for ReForge.

---

## 1. Request & Job Correlation IDs

ReForge implements distributed tracing context using standard HTTP headers and `AsyncLocalStorage`:

- **HTTP Request Header:** `x-request-id` (mirrored by `x-correlation-id`).
- **Generation:** If incoming requests omit `x-request-id`, the `CorrelationIdMiddleware` automatically generates a RFC 4122 UUIDv4 and injects it into both request and response headers.
- **Context Storage:** Downstream handlers and services access the active correlation ID via `AsyncLocalStorage` (`getCorrelationId()`), ensuring asynchronous execution chains preserve context without explicit parameter drilling.
- **Queue & Worker Propagation:**
  - `JobsController` attaches the active correlation ID to `CreateJobInput`.
  - `AnalysisJobModel` stores `correlationId` with a compound index in MongoDB.
  - BullMQ `Job` payloads carry `correlationId`.
  - `AnalysisProcessor` executes within `runWithCorrelationId(correlationId, ...)` and records correlation IDs in job execution logs.

---

## 2. Structured JSON Logging & Automated Redaction

All server logs use `StructuredLogger` emitting single-line JSON records to `stdout` (or `stderr` for errors):

```json
{
  "timestamp": "2026-11-19T14:31:34.123Z",
  "level": "info",
  "context": "AnalysisProcessor",
  "correlationId": "6c4e0b51-31a2-4a0b-8d13-f421115b026e",
  "message": "Processing job job-1795078894123-abc (kind: analysis.run) for project 6afeb27981bb36ef3d7c8215",
  "data": { ... }
}
```

### Sensitive Data Scrubbing Rules
All log strings and structured data pass through `redactSensitive()` prior to serialization:
1. **Bearer / Basic Tokens:** Replaced with `Bearer [REDACTED]` or `Basic [REDACTED]`.
2. **Passwords & Secrets:** Any `password=...`, `"password":"..."`, or `client_secret` value is scrubbed.
3. **API Keys & JWTs:** Pattern matches on `apiKey`, `api_key`, `jwt`, `secret`, `token` are masked.
4. **PEM Private Keys:** RSA/EC/OPENSSH private key blocks are replaced with `[REDACTED_PRIVATE_KEY]`.
5. **Database Connection Strings:** URIs like `mongodb://user:pass@host` are masked to `mongodb://user:[REDACTED]@host`.

---

## 3. Health & Readiness Probes

ReForge provides dual endpoints for Kubernetes, Docker, and load balancer health checking:

| Endpoint | Probe Type | Description | Success Code | Failure Code |
|---|---|---|---|---|
| `GET /health` or `GET /api/v1/health` | **Liveness** | Verifies process is alive and responsive. Returns uptime and service identifier. | `200 OK` | `500` / Connection drop |
| `GET /ready` or `GET /api/v1/ready` | **Readiness** | Verifies subsystem readiness: MongoDB connection state (`readyState === 1`), storage filesystem accessibility (`R_OK | W_OK`), and Redis responsiveness. | `200 OK` | `503 Service Unavailable` |
| `GET /api/v1/health/ready` | **Readiness (Legacy/API)** | Matches `/api/v1/ready` with backward-compatible `database: 'connected'` status. | `200 OK` | `503 Service Unavailable` |

### Sample Readiness Response (`200 OK`):
```json
{
  "status": "ready",
  "database": "connected",
  "checks": {
    "database": "up",
    "redis": "up",
    "storage": "up"
  },
  "timestamp": "2026-11-19T14:31:34.123Z"
}
```

---

## 4. Application & Queue Metrics

`GET /api/v1/metrics` exposes system telemetry and queue counters:

```json
{
  "timestamp": "2026-11-19T14:31:34.123Z",
  "uptimeSeconds": 3482,
  "system": {
    "nodeVersion": "v22.23.5",
    "platform": "linux",
    "memory": {
      "rssBytes": 134217728,
      "heapTotalBytes": 83886080,
      "heapUsedBytes": 52428800,
      "externalBytes": 4194304
    }
  },
  "queue": {
    "name": "analysis-jobs",
    "waiting": 0,
    "active": 1,
    "completed": 42,
    "failed": 0,
    "delayed": 0
  },
  "analysis": {
    "totalJobs": 43,
    "statusCounts": {
      "queued": 0,
      "running": 1,
      "completed": 42,
      "failed": 0,
      "canceled": 0
    },
    "averageDurationMs": 7820
  },
  "logs": {
    "totalRecorded": 254,
    "errorCount": 0,
    "warnCount": 2
  }
}
```

---

## 5. Troubleshooting Procedures

### 1. Job Stuck in `running` Status
- **Diagnostic:** Query `GET /api/v1/metrics` to inspect queue active count and worker status.
- **Log Inspection:** Search logs by `jobId` or `correlationId`. Check worker heartbeat timestamp.
- **Resolution:** If the worker host restarted or aborted unexpectedly, cancel the job via `POST /api/v1/projects/:projectId/jobs/:jobId/cancel` and resubmit with a new `idempotencyKey`. Ephemeral scratch directories under `storage/scratch/<jobId>/` are automatically cleaned up.

### 2. Readiness Probe Returning 503
- **Diagnostic:** Inspect `checks` payload in the 503 response.
  - If `checks.database === 'down'`: Verify MongoDB connection string (`MONGODB_URI`) and replica set health.
  - If `checks.redis === 'down'`: Check Redis daemon status (`redis-server`) or socket path (`storage/redis.sock`).
  - If `checks.storage === 'down'`: Check disk permissions on `storage/` volume (`chmod u+rwx storage`).

### 3. Untrusted Decompiler or REA Timeout
- **Diagnostic:** Look for `EXECUTION_FAILED` or `TIMEOUT` in `AnalysisJobModel.logs`.
- **Resolution:** Verify binary version (`rea --version` must be 6.9.0 with Node `>=22.23.4`). Ensure uploaded artifact satisfies `ArchiveInspector` constraints (uncompressed size <= 250MB, no symlinks, valid magic bytes).
