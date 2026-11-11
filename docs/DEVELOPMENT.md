# ReForge Development Guide

This guide details local environment setup, testing procedures, monorepo scripts, and architectural rules for developers and coding agents.

---

## 1. Prerequisites

- **Node.js:** `>=22.23.4` (verified under Node.js `v22.23.5`).
- **Package Manager:** `pnpm` `v11.6.0+`.
- **REA CLI:** `rea@6.9.0` installed globally or available in `$PATH`.
- **Redis:** Redis Server `7.x+` (runs over Unix domain socket `./storage/redis.sock` or TCP port `6379`).
- **MongoDB:** MongoDB `7.x+` replica set for production. Automated tests use `mongodb-memory-server` out-of-the-box.

---

## 2. Quickstart Setup

```bash
# 1. Clone the repository
git clone https://github.com/organization/ReForge.git
cd ReForge

# 2. Ensure Node.js 22.23.5 is active
export PATH="/home/rails/.nvm/versions/node/v22.23.5/bin:$PATH"

# 3. Install workspace dependencies
pnpm install

# 4. Start local Redis daemon on Unix socket (zero network exposure)
mkdir -p storage
LC_ALL=C LANG=C redis-server --port 0 --unixsocket $(pwd)/storage/redis.sock --daemonize yes

# 5. Build all workspace packages
pnpm -r run build
```

---

## 3. Running Development Services

Start Client, Server, and Background Jobs concurrently with one command:

```bash
# Starts Client (Vite: 5173), Server (NestJS: 3000), and Background Jobs (BullMQ)
pnpm run dev
```

Alternatively, to run services in separate terminal sessions:

### Backend API & Background Jobs (NestJS)
```bash
# Starts NestJS server with file watching on port 3000
pnpm dev:server
```

### Frontend Client (React 19 + Vite)
```bash
# Starts Vite development server on port 5173 with proxy to backend
pnpm dev:client
```

---

## 4. Testing & Verification

Automated test suites run under **Vitest**:

```bash
# Run all workspace test suites (43 tests)
pnpm -r run test

# Run contracts unit test suite (10 tests)
pnpm --filter @reforge/contracts run test

# Run backend Phase 1 E2E integration suite (17 tests)
pnpm --filter @reforge/server run test test/app.e2e-spec.ts

# Run backend Phase 2 Intake & BullMQ E2E suite (16 tests)
pnpm --filter @reforge/server run test test/intake-and-jobs.e2e-spec.ts
```

---

## 5. Database Index Synchronization

Do not enable automatic `syncIndexes()` in production NestJS schemas. To update or verify database indexes on MongoDB:

```bash
# Compiles and runs reviewed administrative index sync script
pnpm --filter @reforge/server run build
node --experimental-strip-types scripts/sync-indexes.ts
```

---

## 6. Coding & Agent Standards

All development must conform to [`AGENTS.md`](file:///home/rails/Work/Github-Repos/ReForge/AGENTS.md):
- **Smallest Correct Change:** Focus on one milestone at a time; avoid speculative refactors.
- **Epistemic Rigor:** Tag every finding `observed`, `inferred`, `proposed`, or `unknown`.
- **Private Docs:** Keep `local/` and `MEMORY.md` git-ignored.
- **Contracts First:** Modify `@reforge/contracts` schemas and test before modifying backend services or frontend UI.
