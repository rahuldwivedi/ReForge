import 'reflect-metadata';
import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import request from 'supertest';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { HealthModule } from '../src/health/health.module.js';
import { UsersModule } from '../src/users/users.module.js';
import { AuthModule } from '../src/auth/auth.module.js';
import { ProjectsModule } from '../src/projects/projects.module.js';
import { SourcesModule } from '../src/sources/sources.module.js';
import { CapabilitiesModule } from '../src/capabilities/capabilities.module.js';
import { JobsModule } from '../src/jobs/jobs.module.js';
import { getRedisConnectionConfig } from '../src/jobs/redis-connection.js';
import { buildTestZip } from './helpers/zip-builder.js';

describe('ReForge Phase 2 Intake & Background Jobs E2E Suite', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;

  let tokenUserA: string;
  let tokenUserB: string;
  let projectAId: string;
  let artifactAId: string;

  const validAttestation = {
    acknowledgedLawfulUse: true,
    rightsHolderDeclaration: true,
    intendedPurpose: 'authorized_modernization',
    ipOwnershipAcknowledged: true
  };

  beforeAll(async () => {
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
        JobsModule
      ]
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();

    // Register User A
    const regResA = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'userA@reforge.test', password: 'password123' });
    tokenUserA = regResA.body.token;

    // Register User B
    const regResB = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'userB@reforge.test', password: 'password123' });
    tokenUserB = regResB.body.token;

    // Create Project A under User A
    const projRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenUserA}`)
      .send({
        name: 'Phase 2 Test Project',
        description: 'Testing artifact intake and BullMQ queues'
      });
    projectAId = projRes.body.project._id;
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  describe('1. Capabilities Preflight API', () => {
    it('GET /api/v1/capabilities returns 200 with engine and format matrix', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/capabilities');
      expect(res.status).toBe(200);
      expect(res.body.engine).toBe('REA');
      expect(res.body.engineVersion).toBeDefined();
      expect(Array.isArray(res.body.supportedFormats)).toBe(true);

      const jsFormat = res.body.supportedFormats.find((f: any) => f.format === 'javascript_bundle');
      expect(jsFormat?.supported).toBe(true);

      const apkFormat = res.body.supportedFormats.find((f: any) => f.format === 'android_apk');
      expect(apkFormat?.supported).toBe(false);

      expect(res.body.systemStatus).toBeDefined();
      expect(res.body.systemStatus.maxFileSizeMb).toBe(100);
      expect(res.body.systemStatus.externalLlmEnabled).toBe(false);
    });
  });

  describe('2. Safe Artifact Intake & Validation', () => {
    it('rejects upload without authentication', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/artifacts`)
        .attach('file', Buffer.from('console.log(1)'), 'app.js');
      expect(res.status).toBe(401);
    });

    it('rejects upload without attestation', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/artifacts`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .attach('file', Buffer.from('console.log(1)'), 'app.js');
      expect(res.status).toBe(400);
    });

    it('rejects upload when attestation lawful use is false', async () => {
      const invalidAttest = { ...validAttestation, acknowledgedLawfulUse: false };
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/artifacts`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .field('attestation', JSON.stringify(invalidAttest))
        .attach('file', Buffer.from('console.log(1)'), 'app.js');
      expect(res.status).toBe(400);
    });

    it('rejects ZIP with path traversal entry (../../etc/passwd)', async () => {
      const maliciousZip = buildTestZip([
        { name: '../../etc/passwd', content: 'root:x:0:0::/root:/bin/bash' }
      ]);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/artifacts`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .field('attestation', JSON.stringify(validAttestation))
        .attach('file', maliciousZip, 'malicious.zip');

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Path traversal/i);
    });

    it('rejects ZIP containing symbolic links', async () => {
      const symlinkZip = buildTestZip([
        { name: 'link_to_root', content: '/etc/shadow', isSymlink: true }
      ]);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/artifacts`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .field('attestation', JSON.stringify(validAttestation))
        .attach('file', symlinkZip, 'symlink.zip');

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/symbolic links/i);
    });

    it('successfully accepts valid ZIP archive and computes SHA-256', async () => {
      const cleanZip = buildTestZip([
        { name: 'index.js', content: 'module.exports = { greet: () => "hello" };' },
        { name: 'package.json', content: '{"name":"test-pkg","version":"1.0.0"}' }
      ]);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/artifacts`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .field('attestation', JSON.stringify(validAttestation))
        .attach('file', cleanZip, 'clean-package.zip');

      expect(res.status).toBe(201);
      expect(res.body.artifact).toBeDefined();
      expect(res.body.artifact.detectedFormat).toBe('zip_archive');
      expect(res.body.artifact.sha256).toBeDefined();
      expect(res.body.artifact.status).toBe('validated');
      expect(res.body.artifact.entryCount).toBe(2);

      artifactAId = res.body.artifact._id;
    });

    it('successfully accepts standalone JavaScript bundle', async () => {
      const jsCode = 'const electron = require("electron");\nconsole.log("Ready");';
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/artifacts`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .field('attestation', JSON.stringify(validAttestation))
        .attach('file', Buffer.from(jsCode, 'utf8'), 'bundle.js');

      expect(res.status).toBe(201);
      expect(res.body.artifact.detectedFormat).toBe('javascript_bundle');
    });

    it('lists uploaded artifacts for project', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/artifacts`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(200);
      expect(res.body.artifacts.length).toBeGreaterThanOrEqual(2);
    });

    it('allows User A to download their artifact', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/artifacts/${artifactAId}/download`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-disposition']).toMatch(/clean-package\.zip/);
    });

    it('enforces tenant isolation: User B cannot access or download User A artifact', async () => {
      const getRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/artifacts/${artifactAId}`)
        .set('Authorization', `Bearer ${tokenUserB}`);
      expect(getRes.status).toBe(404);

      const dlRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/artifacts/${artifactAId}/download`)
        .set('Authorization', `Bearer ${tokenUserB}`);
      expect(dlRes.status).toBe(404);

      const delRes = await request(app.getHttpServer())
        .delete(`/api/v1/projects/${projectAId}/artifacts/${artifactAId}`)
        .set('Authorization', `Bearer ${tokenUserB}`);
      expect(delRes.status).toBe(404);
    });
  });

  describe('3. BullMQ Job Queue, Idempotency, and Worker Execution', () => {
    let createdJobId: string;

    it('submits an analysis job to BullMQ queue', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/jobs`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .send({
          sourceArtifactId: artifactAId,
          kind: 'source.validate',
          idempotencyKey: 'idem-key-001'
        });

      expect(res.status).toBe(201);
      expect(res.body.job).toBeDefined();
      expect(res.body.job.jobId).toBeDefined();
      expect(res.body.job.status).toBe('queued');
      createdJobId = res.body.job.jobId;
    });

    it('enforces idempotency: duplicate job submission returns existing job', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/jobs`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .send({
          sourceArtifactId: artifactAId,
          kind: 'source.validate',
          idempotencyKey: 'idem-key-001' // Duplicate key
        });

      expect(res.status).toBe(201);
      expect(res.body.job.jobId).toBe(createdJobId);
    });

    it('worker processes the job and reaches completed state', async () => {
      // Poll until worker finishes (up to 10 seconds)
      let finalJob: any;
      for (let i = 0; i < 40; i++) {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/projects/${projectAId}/jobs/${createdJobId}`)
          .set('Authorization', `Bearer ${tokenUserA}`);
        if (res.body.job.status === 'completed' || res.body.job.status === 'failed') {
          finalJob = res.body.job;
          break;
        }
        await new Promise((r) => setTimeout(r, 250));
      }

      expect(finalJob).toBeDefined();
      expect(finalJob.status).toBe('completed');
      expect(finalJob.progressPercent).toBe(100);
      expect(finalJob.resultRef).toBeDefined();
      expect(finalJob.logs.length).toBeGreaterThan(1);
    });

    it('supports job cancellation for queued/running jobs', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/jobs`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .send({
          sourceArtifactId: artifactAId,
          kind: 'analysis.run',
          idempotencyKey: 'cancel-test-job'
        });

      const cancelJobId = res.body.job.jobId;

      const cancelRes = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/jobs/${cancelJobId}/cancel`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(cancelRes.status).toBe(201);
      expect(cancelRes.body.job.status).toBe('canceled');
    });

    it('enforces tenant isolation: User B cannot access or cancel User A jobs', async () => {
      const getRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/jobs/${createdJobId}`)
        .set('Authorization', `Bearer ${tokenUserB}`);
      expect(getRes.status).toBe(404);

      const cancelRes = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/jobs/${createdJobId}/cancel`)
        .set('Authorization', `Bearer ${tokenUserB}`);
      expect(cancelRes.status).toBe(404);
    });
  });
});
