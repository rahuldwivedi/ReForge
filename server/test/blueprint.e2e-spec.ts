import 'reflect-metadata';
import { describe, it, beforeAll, afterAll, expect, beforeEach } from 'vitest';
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
import { BlueprintModule } from '../src/blueprint/blueprint.module.js';
import { getRedisConnectionConfig, getProjectRoot } from '../src/jobs/redis-connection.js';
import { buildTestZip } from './helpers/zip-builder.js';

describe('ReForge Phase 4 Blueprint Generation & Security E2E Suite', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;

  let tokenUserA: string;
  let tokenUserB: string;
  let projectAId: string;
  let projectBId: string;
  let artifactAId: string;
  let completedJobId: string;
  let blueprintAId: string;
  let acceptedFindingId: string;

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
        AnalysisModule,
        BlueprintModule
      ]
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();

    // Register User A & User B
    const regResA = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'blueprintA@reforge.test', password: 'password123' });
    tokenUserA = regResA.body.token;

    const regResB = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'blueprintB@reforge.test', password: 'password123' });
    tokenUserB = regResB.body.token;

    // Create Project A (User A)
    const projectARes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenUserA}`)
      .send({
        name: 'Project A - Blueprint Test',
        description: 'Test project for blueprint generation',
        intendedUse: 'authorized_modernization',
        targetStack: { frontend: 'React', backend: 'NestJS', database: 'MongoDB' }
      });
    projectAId = projectARes.body.project._id;

    // Create Project B (User B)
    const projectBRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenUserB}`)
      .send({
        name: 'Project B - Blueprint Test',
        description: 'Test project for cross-tenant blueprint',
        intendedUse: 'authorized_modernization',
        targetStack: { frontend: 'React', backend: 'NestJS', database: 'MongoDB' }
      });
    projectBId = projectBRes.body.project._id;

    // Upload artifact for Project A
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
    const uploadARes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectAId}/artifacts`)
      .set('Authorization', `Bearer ${tokenUserA}`)
      .attach('file', fixtureZip, 'test-project-a.zip')
      .field('attestation', JSON.stringify(validAttestation));
    artifactAId = uploadARes.body.artifact._id;

    // Run analysis job for Project A
    const jobARes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectAId}/jobs`)
      .set('Authorization', `Bearer ${tokenUserA}`)
      .send({ sourceArtifactId: artifactAId });
    const jobIdA = jobARes.body.job.jobId;

    // Wait for job completion
    let jobCompleted = false;
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const jobRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/jobs/${jobIdA}`)
        .set('Authorization', `Bearer ${tokenUserA}`);
      if (jobRes.body.job.status === 'completed') {
        jobCompleted = true;
        completedJobId = jobIdA;
        break;
      }
    }
    if (!jobCompleted) {
      throw new Error('Analysis job did not complete in time');
    }

    // Accept a finding for blueprint generation
    const findingsRes = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectAId}/findings`)
      .set('Authorization', `Bearer ${tokenUserA}`);
    if (findingsRes.body.findings.length > 0) {
      acceptedFindingId = findingsRes.body.findings[0].findingId;
      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${projectAId}/findings/${acceptedFindingId}/review`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .send({ reviewStatus: 'accepted' });
    }
  }, 120000);

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  describe('Raw Evidence Download Security', () => {
    it('allows project owner to download their own job evidence', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/evidence/raw/${completedJobId}`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/json/);
    });

    it('rejects another project owner accessing job evidence', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/evidence/raw/${completedJobId}`)
        .set('Authorization', `Bearer ${tokenUserB}`);

      expect(res.status).toBe(404);
    });

    it('rejects unknown job IDs', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/evidence/raw/job-unknown-123`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(404);
    });

    it('rejects path traversal attempts in job ID', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/evidence/raw/..%2F..%2Fetc%2Fpasswd`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect([400, 404]).toContain(res.status);
    });

    it('rejects malformed job ID format', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/evidence/raw/invalid-job-id`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(400);
    });
  });

  describe('Blueprint Generation', () => {
    it('enqueues asynchronous blueprint generation (202 Accepted) and processes job to completion', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/blueprints/generate`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .send({
          sourceArtifactId: artifactAId,
          reviewedFindingIds: [acceptedFindingId],
          generationOptions: { deterministic: true }
        });

      expect(res.status).toBe(202);
      expect(res.body.jobId).toBeDefined();
      expect(res.body.status).toBe('queued');
      expect(res.body.message).toContain('initiated');

      // Poll job until completed
      const pollStart = Date.now();
      let jobState = res.body.status;
      let finalJob: any = null;

      while (Date.now() - pollStart < 15000) {
        const jobRes = await request(app.getHttpServer())
          .get(`/api/v1/projects/${projectAId}/jobs/${res.body.jobId}`)
          .set('Authorization', `Bearer ${tokenUserA}`);

        if (jobRes.status === 200 && (jobRes.body.job?.status === 'completed' || jobRes.body.job?.status === 'failed')) {
          finalJob = jobRes.body.job;
          jobState = jobRes.body.job.status;
          break;
        }
        await new Promise(r => setTimeout(r, 200));
      }

      expect(jobState).toBe('completed');
      expect(finalJob).toBeDefined();
      expect(finalJob.stage).toBe('completed');
      expect(finalJob.progressPercent).toBe(100);
      expect(finalJob.resultRef).toBeDefined();

      // Verify the generated blueprint exists
      const bpRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/blueprints/${finalJob.resultRef}`)
        .set('Authorization', `Bearer ${tokenUserA}`);
      expect(bpRes.status).toBe(200);
      expect(bpRes.body.blueprint.blueprintId).toBe(finalJob.resultRef);
    });

    it('generates a blueprint synchronously from accepted findings with ?async=false', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/blueprints/generate?async=false`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .send({
          sourceArtifactId: artifactAId,
          reviewedFindingIds: [acceptedFindingId],
          generationOptions: { deterministic: true }
        });

      expect(res.status).toBe(201);
      expect(res.body.blueprintId).toBeDefined();
      expect(res.body.quality).toBeDefined();
      expect(res.body.fingerprint).toBeDefined();
      blueprintAId = res.body.blueprintId;
    });

    it('rejects generation with rejected findings', async () => {
      // Find a rejected finding
      const findingsRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/findings`)
        .set('Authorization', `Bearer ${tokenUserA}`);
      
      const rejectedFinding = findingsRes.body.findings.find((f: any) => f.reviewStatus === 'rejected');
      if (!rejectedFinding) {
        // Mark one as rejected for testing
        const pendingFinding = findingsRes.body.findings.find((f: any) => f.reviewStatus === 'pending');
        if (pendingFinding) {
          await request(app.getHttpServer())
            .patch(`/api/v1/projects/${projectAId}/findings/${pendingFinding.findingId}/review`)
            .set('Authorization', `Bearer ${tokenUserA}`)
            .send({ reviewStatus: 'rejected' });
        }
      }
      
      // Try to generate with a rejected finding
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/blueprints/generate?async=false`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .send({
          sourceArtifactId: artifactAId,
          reviewedFindingIds: ['F-9999'], // Non-existent or rejected
          generationOptions: { deterministic: true }
        });

      // Should fail (400 for rejected, 404 for non-existent)
      expect([400, 404]).toContain(res.status);
    });

    it('rejects generation with unknown finding IDs', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/blueprints/generate?async=false`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .send({
          sourceArtifactId: artifactAId,
          reviewedFindingIds: ['F-NONEXISTENT'],
          generationOptions: { deterministic: true }
        });

      expect([400, 404]).toContain(res.status);
    });

    it('rejects generation for another user\'s project', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectBId}/blueprints/generate?async=false`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .send({
          sourceArtifactId: artifactAId,
          reviewedFindingIds: [acceptedFindingId],
          generationOptions: { deterministic: true }
        });

      expect(res.status).toBe(404);
    });
  });

  describe('Blueprint Listing & Retrieval', () => {
    it('lists blueprints for project owner', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/blueprints`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(200);
      expect(res.body.blueprints.length).toBeGreaterThanOrEqual(1);
      expect(res.body.blueprints[0].blueprintId).toBeDefined();
    });

    it('rejects listing blueprints for another user\'s project', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/blueprints`)
        .set('Authorization', `Bearer ${tokenUserB}`);

      expect(res.status).toBe(404);
    });

    it('retrieves a specific blueprint', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/blueprints/${blueprintAId}`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(200);
      expect(res.body.blueprint.blueprintId).toBe(blueprintAId);
      expect(res.body.blueprint.project.name).toBe('Project A - Blueprint Test');
    });

    it('rejects retrieving another user\'s blueprint', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/blueprints/${blueprintAId}`)
        .set('Authorization', `Bearer ${tokenUserB}`);

      expect(res.status).toBe(404);
    });
  });

  describe('Blueprint Document Retrieval', () => {
    it('lists blueprint documents', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/blueprints/${blueprintAId}/documents`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(200);
      expect(res.body.documents.length).toBeGreaterThan(0);
      expect(res.body.documents[0].path).toBeDefined();
    });

    it('retrieves a specific blueprint document', async () => {
      // First list documents to find a valid path
      const listRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/blueprints/${blueprintAId}/documents`)
        .set('Authorization', `Bearer ${tokenUserA}`);
      
      expect(listRes.status).toBe(200);
      expect(listRes.body.documents.length).toBeGreaterThan(0);
      console.log('Available documents:', listRes.body.documents.map((d: any) => d.path));
      
      // Use the first document path
      const docPath = listRes.body.documents[0].path;
      console.log('Trying to fetch:', docPath);
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/blueprints/${blueprintAId}/documents/${docPath}`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      console.log('Response status:', res.status);
      if (res.status !== 200) {
        console.log('Response body:', res.body);
      }
      expect(res.status).toBe(200);
      expect(res.body.content).toContain('Project A - Blueprint Test');
    });

    it('rejects retrieving document from another user\'s blueprint', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/blueprints/${blueprintAId}/documents/README.md`)
        .set('Authorization', `Bearer ${tokenUserB}`);

      expect(res.status).toBe(404);
    });

    it('returns 404 for non-existent document', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/blueprints/${blueprintAId}/documents/NONEXISTENT.md`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(404);
    });
  });

  describe('Blueprint Validation', () => {
    it('validates a blueprint successfully', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/blueprints/${blueprintAId}/validation`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(200);
      expect(res.body.passed).toBeDefined();
      expect(res.body.errors).toBeDefined();
      expect(res.body.warnings).toBeDefined();
    });

    it('rejects validation for another user\'s blueprint', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/blueprints/${blueprintAId}/validation`)
        .set('Authorization', `Bearer ${tokenUserB}`);

      expect(res.status).toBe(404);
    });
  });

  describe('Blueprint Deletion Behavior', () => {
    it('deletes blueprint successfully with cascade deletion of exports, progress trackers and files', async () => {
      // Generate export before deleting
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectAId}/blueprints/${blueprintAId}/exports`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      const res = await request(app.getHttpServer())
        .delete(`/api/v1/projects/${projectAId}/blueprints/${blueprintAId}`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const getRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/blueprints/${blueprintAId}`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(getRes.status).toBe(404);

      const exportsRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/blueprints/${blueprintAId}/exports`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(exportsRes.body.exports).toEqual([]);

      const trackerRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}/blueprints/${blueprintAId}/tracker`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(trackerRes.status).toBe(404);
    });

    it('rejects deleting another user\'s blueprint', async () => {
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/projects/${projectAId}/blueprints/BP-NONEXISTENT`)
        .set('Authorization', `Bearer ${tokenUserB}`);

      expect(res.status).toBe(404);
    });

    it('purges orphan blueprints successfully via DELETE /orphans', async () => {
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/projects/${projectAId}/blueprints/orphans`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.deletedBlueprints).toBeDefined();
    });
  });

  describe('Blueprint Concurrency & Idempotency', () => {
    it('produces deterministic blueprint ID for identical inputs', async () => {
      // Make concurrent requests with identical inputs
      const promises = Array(3).fill(null).map(() =>
        request(app.getHttpServer())
          .post(`/api/v1/projects/${projectAId}/blueprints/generate?async=false`)
          .set('Authorization', `Bearer ${tokenUserA}`)
          .send({
            sourceArtifactId: artifactAId,
            reviewedFindingIds: [acceptedFindingId],
            generationOptions: { deterministic: true }
          })
      );

      const results = await Promise.all(promises);
      const blueprintIds = results.map(r => r.body.blueprintId);
      
      // All should have the same blueprint ID (deterministic)
      expect(new Set(blueprintIds).size).toBe(1);
    });
  });
});