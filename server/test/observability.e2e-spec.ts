import 'reflect-metadata';
import { describe, it, beforeAll, afterAll, expect, beforeEach } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import request from 'supertest';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { Model } from 'mongoose';
import { HealthModule } from '../src/health/health.module.js';
import { UsersModule } from '../src/users/users.module.js';
import { AuthModule } from '../src/auth/auth.module.js';
import { ProjectsModule } from '../src/projects/projects.module.js';
import { SourcesModule } from '../src/sources/sources.module.js';
import { CapabilitiesModule } from '../src/capabilities/capabilities.module.js';
import { JobsModule } from '../src/jobs/jobs.module.js';
import { AnalysisModule } from '../src/analysis/analysis.module.js';
import { BlueprintModule } from '../src/blueprint/blueprint.module.js';
import { ObservabilityModule } from '../src/observability/observability.module.js';
import { getRedisConnectionConfig, getProjectRoot } from '../src/jobs/redis-connection.js';
import { CorrelationIdMiddleware } from '../src/observability/correlation-id.middleware.js';
import { StructuredLogger } from '../src/observability/structured-logger.service.js';
import { redactSensitive, redactString } from '../src/observability/redaction.util.js';
import { AnalysisJobModel, AnalysisJobDocument } from '../src/jobs/schemas/analysis-job.schema.js';

describe('ReForge Phase 6.6 Observability & Production Readiness E2E Suite', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let jobModel: Model<AnalysisJobDocument>;

  let userToken: string;
  let projectId: string;
  let artifactId: string;

  const validAttestation = {
    acknowledgedLawfulUse: true,
    rightsHolderDeclaration: true,
    intendedPurpose: 'authorized_modernization',
    ipOwnershipAcknowledged: true
  };

  const projectRoot = getProjectRoot();

  beforeAll(async () => {
    // Silence logger during tests
    StructuredLogger.setSilentConsole(true);

    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(uri),
        BullModule.forRootAsync({
          useFactory: () => ({
            connection: getRedisConnectionConfig()
          })
        }),
        HealthModule,
        UsersModule,
        AuthModule,
        ProjectsModule,
        SourcesModule,
        CapabilitiesModule,
        JobsModule,
        AnalysisModule,
        BlueprintModule,
        ObservabilityModule
      ]
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(new CorrelationIdMiddleware().use);
    await app.init();

    jobModel = moduleFixture.get<Model<AnalysisJobDocument>>(getModelToken(AnalysisJobModel.name));

    // Register user
    const regRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'observability@reforge.test', password: 'Password123!' });
    userToken = regRes.body.token;

    // Create project
    const projRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        name: 'Observability Test Project',
        description: 'Testing correlation IDs, health checks, metrics, and structured logs'
      });
    projectId = projRes.body.project._id;

    // Upload an artifact for job testing
    const apkPath = path.join(projectRoot, 'fixtures', 'synthetic-android-app', 'sample.apk');
    const uploadRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/artifacts`)
      .set('Authorization', `Bearer ${userToken}`)
      .field('attestation', JSON.stringify(validAttestation))
      .attach('file', apkPath);
    artifactId = uploadRes.body.artifact._id;
  });

  afterAll(async () => {
    StructuredLogger.setSilentConsole(false);
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  beforeEach(() => {
    StructuredLogger.clearHistory();
  });

  describe('1. Request & Correlation ID Tracking', () => {
    it('generates a new UUID correlation ID when x-request-id header is omitted', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health');

      expect(res.status).toBe(200);
      expect(res.headers['x-request-id']).toBeDefined();
      expect(res.headers['x-correlation-id']).toBeDefined();
      // Should match standard UUID format
      expect(res.headers['x-request-id']).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      );
      expect(res.headers['x-correlation-id']).toBe(res.headers['x-request-id']);
    });

    it('preserves client-provided x-request-id header in response', async () => {
      const customId = 'req-trace-custom-98765-xyz';
      const res = await request(app.getHttpServer())
        .get('/api/v1/health')
        .set('x-request-id', customId);

      expect(res.status).toBe(200);
      expect(res.headers['x-request-id']).toBe(customId);
      expect(res.headers['x-correlation-id']).toBe(customId);
    });

    it('preserves client-provided x-correlation-id header when x-request-id is absent', async () => {
      const customCorrId = 'corr-span-alpha-12345';
      const res = await request(app.getHttpServer())
        .get('/api/v1/health')
        .set('x-correlation-id', customCorrId);

      expect(res.status).toBe(200);
      expect(res.headers['x-request-id']).toBe(customCorrId);
      expect(res.headers['x-correlation-id']).toBe(customCorrId);
    });
  });

  describe('2. Health & Readiness Probes', () => {
    it('GET /api/v1/health returns 200 liveness status and uptime', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.service).toBe('reforge-server');
      expect(typeof res.body.uptimeSeconds).toBe('number');
      expect(res.body.timestamp).toBeDefined();
    });

    it('GET /api/v1/health/ready returns 200 readiness status with subsystem checks', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health/ready');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ready');
      expect(res.body.database).toBe('connected');
      expect(res.body.checks).toBeDefined();
      expect(res.body.checks.database).toBe('up');
      expect(res.body.checks.storage).toBe('up');
      expect(res.body.timestamp).toBeDefined();
    });

    it('GET /api/v1/ready returns 200 ready matching /health/ready', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/ready');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ready');
      expect(res.body.database).toBe('connected');
      expect(res.body.checks.storage).toBe('up');
    });
  });

  describe('3. Application & Queue Metrics Endpoint', () => {
    it('GET /api/v1/metrics returns system, queue, and analysis metrics', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/metrics');

      expect(res.status).toBe(200);
      expect(res.body.timestamp).toBeDefined();
      expect(typeof res.body.uptimeSeconds).toBe('number');

      // System metrics
      expect(res.body.system).toBeDefined();
      expect(res.body.system.nodeVersion).toBeDefined();
      expect(res.body.system.platform).toBe(process.platform);
      expect(res.body.system.memory.rssBytes).toBeGreaterThan(0);
      expect(res.body.system.memory.heapUsedBytes).toBeGreaterThan(0);

      // Queue metrics
      expect(res.body.queue).toBeDefined();
      expect(res.body.queue.name).toBe('analysis-jobs');
      expect(typeof res.body.queue.waiting).toBe('number');
      expect(typeof res.body.queue.active).toBe('number');
      expect(typeof res.body.queue.completed).toBe('number');

      // Analysis metrics
      expect(res.body.analysis).toBeDefined();
      expect(typeof res.body.analysis.totalJobs).toBe('number');
      expect(res.body.analysis.statusCounts).toBeDefined();

      // Logging metrics
      expect(res.body.logs).toBeDefined();
      expect(typeof res.body.logs.errorCount).toBe('number');
      expect(typeof res.body.logs.warnCount).toBe('number');
    });
  });

  describe('4. Structured JSON Logging & PII/Secret Redaction', () => {
    it('redacts Bearer tokens from log strings', () => {
      const raw = 'User authenticated with Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.t-ID';
      const scrubbed = redactString(raw);
      expect(scrubbed).not.toContain('eyJhbGci');
      expect(scrubbed).toContain('Bearer [REDACTED]');
    });

    it('redacts password fields in JSON log messages', () => {
      const raw = JSON.stringify({ user: 'admin', password: 'SuperSecretPassword99!' });
      const scrubbed = redactString(raw);
      expect(scrubbed).not.toContain('SuperSecretPassword99!');
      expect(scrubbed).toContain('"password":"[REDACTED]"');
    });

    it('redacts API keys, secrets, and database credentials', () => {
      const rawDb = 'Connected to mongodb://admin:myRootPassword123@localhost:27017/reforge';
      const scrubbedDb = redactString(rawDb);
      expect(scrubbedDb).not.toContain('myRootPassword123');
      expect(scrubbedDb).toContain('mongodb://admin:[REDACTED]@localhost:27017/reforge');

      const rawApiKey = 'Failed request with api_key: "sk-ant-api03-secret123456"';
      const scrubbedApiKey = redactString(rawApiKey);
      expect(scrubbedApiKey).not.toContain('sk-ant-api03-secret123456');
    });

    it('redacts PEM private key blocks', () => {
      const pemKey = `-----BEGIN RSA PRIVATE KEY-----
MIIEowIBAAKCAQEA0Y1+abcdefghijklmnopqrstuvwxyz
-----END RSA PRIVATE KEY-----`;
      const scrubbed = redactString(pemKey);
      expect(scrubbed).not.toContain('MIIEowIBAAKCAQEA0Y1+');
      expect(scrubbed).toBe('[REDACTED_PRIVATE_KEY]');
    });

    it('redacts sensitive object keys deeply with redactSensitive', () => {
      const payload = {
        name: 'ReForge',
        auth: {
          token: 'jwt-access-token-999',
          client_secret: 'client-sec-888',
          user: {
            email: 'admin@reforge.test',
            password: 'my-plaintext-password'
          }
        }
      };

      const redacted = redactSensitive(payload);
      expect(redacted.name).toBe('ReForge');
      expect(redacted.auth.token).toBe('[REDACTED]');
      expect(redacted.auth.client_secret).toBe('[REDACTED]');
      expect(redacted.auth.user.email).toBe('admin@reforge.test');
      expect(redacted.auth.user.password).toBe('[REDACTED]');
    });

    it('StructuredLogger writes formatted JSON entries containing timestamp, level, context, and message', () => {
      const logger = new StructuredLogger();
      logger.log('Application started successfully', 'Bootstrap');
      logger.warn('Resource usage near threshold', 'MemoryMonitor');
      logger.error('Unexpected database failure: password=unredactedPass', 'Database');

      const history = StructuredLogger.getHistory();
      expect(history.length).toBe(3);

      const infoLog = history.find(h => h.level === 'info');
      expect(infoLog).toBeDefined();
      expect(infoLog?.timestamp).toBeDefined();
      expect(infoLog?.context).toBe('Bootstrap');
      expect(infoLog?.message).toBe('Application started successfully');

      const errorLog = history.find(h => h.level === 'error');
      expect(errorLog).toBeDefined();
      expect(errorLog?.level).toBe('error');
      expect(errorLog?.message).not.toContain('unredactedPass');
      expect(errorLog?.message).toContain('[REDACTED]');
    });
  });

  describe('5. Job Correlation & BullMQ Tracking', () => {
    it('propagates correlation ID into created job document and logs', async () => {
      const testCorrelationId = 'corr-job-test-777888-abc';

      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/jobs`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('x-request-id', testCorrelationId)
        .send({
          sourceArtifactId: artifactId,
          idempotencyKey: `idemp-corr-${Date.now()}`
        });

      expect(res.status).toBe(201);
      expect(res.body.job).toBeDefined();
      expect(res.body.job.jobId).toBeDefined();
      expect(res.body.job.correlationId).toBe(testCorrelationId);

      // Verify MongoDB document has correlationId persisted
      const savedJob = await jobModel.findOne({ jobId: res.body.job.jobId }).exec();
      expect(savedJob).toBeDefined();
      expect(savedJob?.correlationId).toBe(testCorrelationId);
      expect(savedJob?.logs.some(l => l.includes(testCorrelationId))).toBe(true);
    });
  });
});
