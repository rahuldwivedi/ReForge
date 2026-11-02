import 'reflect-metadata';
import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import request from 'supertest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { HealthModule } from '../src/health/health.module.js';
import { UsersModule } from '../src/users/users.module.js';
import { AuthModule } from '../src/auth/auth.module.js';
import { ProjectsModule } from '../src/projects/projects.module.js';
import { SourcesModule } from '../src/sources/sources.module.js';
import { CapabilitiesModule } from '../src/capabilities/capabilities.module.js';
import { JobsModule } from '../src/jobs/jobs.module.js';
import { AnalysisModule } from '../src/analysis/analysis.module.js';
import { getRedisConnectionConfig, getProjectRoot } from '../src/jobs/redis-connection.js';
import { buildTestZip } from './helpers/zip-builder.js';
import { REAAdapter } from '../src/analysis/rea.adapter.js';

describe('ReForge Phase 3 REA Investigation Engine & Evidence E2E Suite', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let reaAdapter: REAAdapter;

  let tokenUserA: string;
  let tokenUserB: string;
  let projectAId: string;
  let artifactAId: string;
  let completedJobId: string;
  let sampleFindingId: string;
  let sampleEvidenceId: string;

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
        JobsModule,
        AnalysisModule
      ]
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();

    reaAdapter = app.get(REAAdapter);

    // Register User A & User B
    const regResA = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'investigatorA@reforge.test', password: 'password123' });
    tokenUserA = regResA.body.token;

    const regResB = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'investigatorB@reforge.test', password: 'password123' });
    tokenUserB = regResB.body.token;

    // Create Project A under User A
    const projRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenUserA}`)
      .send({
        name: 'Phase 3 Synthetic Electron Investigation',
        description: 'Automated REA 6.9.0 static AST analysis verification'
      });
    projectAId = projRes.body.project._id;

    // Package actual files from fixtures/synthetic-electron-app
    const fixtureRoot = path.resolve(getProjectRoot(), 'fixtures', 'synthetic-electron-app');
    const mainJs = fs.readFileSync(path.join(fixtureRoot, 'main.js'), 'utf8');
    const preloadJs = fs.readFileSync(path.join(fixtureRoot, 'preload.js'), 'utf8');
    const rendererJs = fs.readFileSync(path.join(fixtureRoot, 'renderer.js'), 'utf8');
    const pkgJson = fs.readFileSync(path.join(fixtureRoot, 'package.json'), 'utf8');
    const indexHtml = fs.readFileSync(path.join(fixtureRoot, 'index.html'), 'utf8');

    const fixtureZip = buildTestZip([
      { name: 'main.js', content: mainJs },
      { name: 'preload.js', content: preloadJs },
      { name: 'renderer.js', content: rendererJs },
      { name: 'package.json', content: pkgJson },
      { name: 'index.html', content: indexHtml }
    ]);

    // Upload artifact to Project A
    const upRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectAId}/artifacts`)
      .set('Authorization', `Bearer ${tokenUserA}`)
      .field('attestation', JSON.stringify(validAttestation))
      .attach('file', fixtureZip, 'synthetic-electron-app.zip');

    expect(upRes.status).toBe(201);
    artifactAId = upRes.body.artifact._id;
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  describe('1. REA Adapter Preflight & Format Support', () => {
    it('verifies REA 6.9.0 preflight diagnostics', async () => {
      const preflight = await reaAdapter.preflight();
      expect(preflight.ready).toBe(true);
      expect(preflight.version).toBe('6.9.0');
      expect(preflight.diagnostics.length).toBeGreaterThan(0);
    });

    it('identifies supported and unsupported formats', () => {
      expect(reaAdapter.supports({ kind: 'electron_asar' })).toBe(true);
      expect(reaAdapter.supports({ kind: 'zip_archive' })).toBe(true);
      expect(reaAdapter.supports({ kind: 'javascript_bundle' })).toBe(true);
      expect(reaAdapter.supports({ kind: 'android_apk' })).toBe(false);
      expect(reaAdapter.supports({ kind: 'native_elf' })).toBe(false);
    });
  });

  describe('2. Background Analysis Pipeline Execution', () => {
    it('submits analysis.run job and executes real REA AST analysis', async () => {
      const submitRes = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/jobs`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .send({
          sourceArtifactId: artifactAId,
          kind: 'analysis.run',
          idempotencyKey: 'phase3-run-001'
        });

      expect(submitRes.status).toBe(201);
      expect(submitRes.body.job.status).toBe('queued');
      completedJobId = submitRes.body.job.jobId;

      // Poll until worker finishes REA analysis & normalization
      let finalJob: any;
      for (let i = 0; i < 30; i++) {
        const checkRes = await request(app.getHttpServer())
          .get(`/api/v1/projects/${projectAId}/jobs/${completedJobId}`)
          .set('Authorization', `Bearer ${tokenUserA}`);

        if (checkRes.body.job.status === 'completed' || checkRes.body.job.status === 'failed') {
          finalJob = checkRes.body.job;
          break;
        }
        await new Promise((r) => setTimeout(r, 500));
      }

      expect(finalJob).toBeDefined();
      expect(finalJob.status).toBe('completed');
      expect(finalJob.stage).toBe('review');
      expect(finalJob.progressPercent).toBe(100);
      expect(finalJob.resultRef).toContain('evidence://');
      expect(finalJob.currentMilestone).toContain('Investigation complete');
    }, 25000);
  });

  describe('3. Evidence Normalization & Findings Verification', () => {
    it('GET /api/v1/projects/:id/investigation returns summary metrics', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/investigation`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(200);
      expect(res.body.counts.totalFindings).toBeGreaterThanOrEqual(5);
      expect(res.body.counts.observed).toBeGreaterThanOrEqual(4);
      expect(res.body.counts.inferred).toBeGreaterThanOrEqual(1);
      expect(res.body.counts.unknown).toBeGreaterThanOrEqual(1);
      expect(res.body.counts.evidenceCount).toBeGreaterThanOrEqual(5);
      expect(res.body.preflight.ready).toBe(true);
    });

    it('recovers all known IPC channels (notes:list, app:ping)', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/findings?category=api`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(200);
      const findings = res.body.findings;

      const notesListFinding = findings.find((f: any) => f.title.includes('notes:list'));
      expect(notesListFinding).toBeDefined();
      expect(notesListFinding.epistemicStatus).toBe('observed');
      expect(notesListFinding.confidence).toBe(1.0);
      expect(notesListFinding.evidenceIds.length).toBeGreaterThan(0);

      const appPingFinding = findings.find((f: any) => f.title.includes('app:ping'));
      expect(appPingFinding).toBeDefined();
      expect(appPingFinding.epistemicStatus).toBe('observed');

      sampleFindingId = notesListFinding.findingId;
      sampleEvidenceId = notesListFinding.evidenceIds[0];
    });

    it('recovers ContextBridge API (api.ping, api.listNotes)', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/findings?category=api`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      const bridgeFinding = res.body.findings.find((f: any) => f.title.includes('ContextBridge API: api'));
      expect(bridgeFinding).toBeDefined();
      expect(bridgeFinding.statement).toContain('listNotes');
      expect(bridgeFinding.statement).toContain('ping');
      expect(bridgeFinding.epistemicStatus).toBe('observed');
    });

    it('preserves exact source locators in linked evidence records', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/evidence/${sampleEvidenceId}`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(200);
      const ev = res.body.evidence;
      expect(ev.evidenceId).toBe(sampleEvidenceId);
      expect(ev.tool).toBe('REA');
      expect(ev.toolVersion).toBe('6.9.0');
      expect(ev.sourceLocator.filePath).toBeDefined();
      expect(ev.dataSnippet).toBeDefined();
    });

    it('records unknown finding for runtime reachability and dynamic execution limits', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/findings?epistemicStatus=unknown`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(200);
      expect(res.body.findings.length).toBeGreaterThanOrEqual(1);
      const unknownF = res.body.findings[0];
      expect(unknownF.epistemicStatus).toBe('unknown');
      expect(unknownF.confidence).toBe(0.0);
      expect(unknownF.evidenceIds.length).toBe(0);
    });
  });

  describe('4. Finding Review & Raw Evidence Stream', () => {
    it('allows user to review finding and attach correction note', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/projects/${projectAId}/findings/${sampleFindingId}/review`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .send({
          reviewStatus: 'accepted',
          userCorrection: 'Verified against main IPC registration'
        });

      expect(res.status).toBe(200);
      expect(res.body.finding.reviewStatus).toBe('accepted');
      expect(res.body.finding.userCorrection).toBe('Verified against main IPC registration');
    });

    it('allows user to download raw REA evidence JSON file', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/evidence/raw/${completedJobId}`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/json/);
    });
  });

  describe('5. Adapter Error Handling, Timeout, and Isolation', () => {
    it('handles REA timeout gracefully with bounded execution limits', async () => {
      await expect(
        reaAdapter.analyze({
          safePath: path.resolve(getProjectRoot(), 'fixtures', 'synthetic-electron-app'),
          jobId: 'timeout-job-test',
          timeoutMs: 1 // 1ms forces immediate timeout kill
        })
      ).rejects.toThrow(/timed out/i);
    });

    it('handles cancellation via AbortSignal', async () => {
      const controller = new AbortController();
      controller.abort();

      await expect(
        reaAdapter.analyze({
          safePath: path.resolve(getProjectRoot(), 'fixtures', 'synthetic-electron-app'),
          jobId: 'abort-job-test',
          signal: controller.signal
        })
      ).rejects.toThrow(/JOB_CANCELED/i);
    });

    it('enforces multi-tenant isolation: User B cannot access User A investigation', async () => {
      const sumRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/investigation`)
        .set('Authorization', `Bearer ${tokenUserB}`);
      expect(sumRes.status).toBe(404);

      const findRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/findings`)
        .set('Authorization', `Bearer ${tokenUserB}`);
      expect(findRes.status).toBe(404);

      const revRes = await request(app.getHttpServer())
        .patch(`/api/v1/projects/${projectAId}/findings/${sampleFindingId}/review`)
        .set('Authorization', `Bearer ${tokenUserB}`)
        .send({ reviewStatus: 'flagged' });
      expect(revRes.status).toBe(404);

      const evRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/evidence/${sampleEvidenceId}`)
        .set('Authorization', `Bearer ${tokenUserB}`);
      expect(evRes.status).toBe(404);
    });
  });
});
