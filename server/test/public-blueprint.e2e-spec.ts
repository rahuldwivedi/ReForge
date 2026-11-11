import 'reflect-metadata';
import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import request from 'supertest';
import { HealthModule } from '../src/health/health.module.js';
import { UsersModule } from '../src/users/users.module.js';
import { AuthModule } from '../src/auth/auth.module.js';
import { ProjectsModule } from '../src/projects/projects.module.js';
import { SourcesModule } from '../src/sources/sources.module.js';
import { CapabilitiesModule } from '../src/capabilities/capabilities.module.js';
import { JobsModule } from '../src/jobs/jobs.module.js';
import { AnalysisModule } from '../src/analysis/analysis.module.js';
import { BlueprintModule } from '../src/blueprint/blueprint.module.js';
import { getRedisConnectionConfig } from '../src/jobs/redis-connection.js';
import { buildTestZip } from './helpers/zip-builder.js';
import * as fs from 'node:fs';
import * as path from 'node:path';

describe('Phase 9 Public Blueprint Showcase & Community Publishing E2E Suite', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;

  let tokenUserA: string;
  let tokenUserB: string;
  let publicProjectId: string;
  let privateProjectId: string;
  let publicBlueprintId: string;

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

    // 1. Register User A & User B
    const regResA = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'owner@reforge.test', password: 'password123' });
    tokenUserA = regResA.body.token;

    const regResB = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'stranger@reforge.test', password: 'password123' });
    tokenUserB = regResB.body.token;

    // 2. Create Public Project under User A
    const pubProjRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenUserA}`)
      .send({
        name: 'Nainitaal Pizza Chain Mobile App',
        description: 'Android APK reverse engineered into modern React and NestJS architecture',
        intendedUse: 'authorized_modernization',
        targetStack: { frontend: 'React + Vite', backend: 'NestJS', database: 'PostgreSQL' }
      });
    publicProjectId = pubProjRes.body.project._id;

    // 3. Create Private Project under User A
    const privProjRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenUserA}`)
      .send({
        name: 'Internal Confidential Service',
        description: 'Private proprietary app that must remain unlisted',
        intendedUse: 'authorized_modernization'
      });
    privateProjectId = privProjRes.body.project._id;
    expect(privProjRes.body.project.visibility).toBe('private');

    // 4. Ingest artifact into Public Project to generate findings & blueprint
    const fixtureRoot = path.resolve(process.cwd(), '..', 'fixtures', 'synthetic-electron-app');
    const effectiveFixtureRoot = fs.existsSync(fixtureRoot)
      ? fixtureRoot
      : path.resolve(process.cwd(), 'fixtures', 'synthetic-electron-app');
    const mainJs = fs.readFileSync(path.join(effectiveFixtureRoot, 'main.js'), 'utf8');
    const preloadJs = fs.readFileSync(path.join(effectiveFixtureRoot, 'preload.js'), 'utf8');
    const rendererJs = fs.readFileSync(path.join(effectiveFixtureRoot, 'renderer.js'), 'utf8');
    const pkgJson = fs.readFileSync(path.join(effectiveFixtureRoot, 'package.json'), 'utf8');
    const indexHtml = fs.readFileSync(path.join(effectiveFixtureRoot, 'index.html'), 'utf8');

    const zipBuffer = buildTestZip([
      { name: 'main.js', content: mainJs },
      { name: 'preload.js', content: preloadJs },
      { name: 'renderer.js', content: rendererJs },
      { name: 'package.json', content: pkgJson },
      { name: 'index.html', content: indexHtml }
    ]);
    const uploadRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${publicProjectId}/artifacts`)
      .set('Authorization', `Bearer ${tokenUserA}`)
      .attach('file', zipBuffer, 'app.zip')
      .field('attestation', JSON.stringify(validAttestation));
    expect(uploadRes.status).toBe(201);
    const artifactId = uploadRes.body.artifact._id;

    // 5. Trigger Analysis Job
    const jobRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${publicProjectId}/jobs`)
      .set('Authorization', `Bearer ${tokenUserA}`)
      .send({ sourceArtifactId: artifactId });
    expect(jobRes.status).toBe(201);
    const jobId = jobRes.body.job.jobId;

    // Wait for job to complete
    let attempts = 0;
    while (attempts < 30) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const checkRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${publicProjectId}/jobs/${jobId}`)
        .set('Authorization', `Bearer ${tokenUserA}`);
      if (checkRes.body.job.status === 'completed' || checkRes.body.job.status === 'failed') {
        break;
      }
      attempts++;
    }

    // 6. Accept finding to satisfy quality gates
    const findingsRes = await request(app.getHttpServer())
      .get(`/api/v1/projects/${publicProjectId}/findings`)
      .set('Authorization', `Bearer ${tokenUserA}`);
    
    let acceptedFindingId = '';
    if (findingsRes.body.findings?.length > 0) {
      acceptedFindingId = findingsRes.body.findings[0].findingId;
      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${publicProjectId}/findings/${acceptedFindingId}/review`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .send({ reviewStatus: 'accepted' });
    }

    // 7. Generate Blueprint for the Public Project
    const bpRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${publicProjectId}/blueprints/generate?async=false`)
      .set('Authorization', `Bearer ${tokenUserA}`)
      .send({
        sourceArtifactId: artifactId,
        reviewedFindingIds: acceptedFindingId ? [acceptedFindingId] : [],
        generationOptions: { deterministic: true }
      });
    expect(bpRes.status).toBe(201);
    publicBlueprintId = bpRes.body.blueprintId;

    // Toggle publicProjectId to visibility: 'public' after blueprint generated
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/projects/${publicProjectId}`)
      .set('Authorization', `Bearer ${tokenUserA}`)
      .send({ visibility: 'public' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.project.visibility).toBe('public');
  }, 60000);

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('Test 9.1: Anonymous GET /api/v1/public/blueprints returns public project and excludes private projects', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/public/blueprints');

    expect(res.status).toBe(200);
    expect(res.body.blueprints).toBeDefined();
    expect(Array.isArray(res.body.blueprints)).toBe(true);

    const publicCard = res.body.blueprints.find((b: any) => b.projectId === publicProjectId);
    expect(publicCard).toBeDefined();
    expect(publicCard.name).toBe('Nainitaal Pizza Chain Mobile App');
    expect(publicCard.slug).toBe('nainitaal-pizza-chain-mobile-app');
    expect(publicCard.revision).toBe(1);
    expect(publicCard.findingsCount).toBeGreaterThanOrEqual(1);

    // Ensure private project is NOT listed
    const privateCard = res.body.blueprints.find((b: any) => b.projectId === privateProjectId);
    expect(privateCard).toBeUndefined();
  });

  it('Test 9.2: Anonymous GET /api/v1/public/blueprints/:projectId returns public project detail with manifest', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/public/blueprints/${publicProjectId}`);

    expect(res.status).toBe(200);
    expect(res.body.project).toBeDefined();
    expect(res.body.project.id).toBe(publicProjectId);
    expect(res.body.project.visibility).toBe('public');
    expect(res.body.blueprint).toBeDefined();
    expect(res.body.blueprint.blueprintId).toBe(publicBlueprintId);
    expect(res.body.documents).toBeDefined();
    expect(Array.isArray(res.body.documents)).toBe(true);
    expect(res.body.documents.length).toBeGreaterThan(0);
    expect(res.body.documents).toContain('README.md');
  });

  it('Test 9.3: Anonymous GET /api/v1/public/blueprints/:projectId returns 404 for private project', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/public/blueprints/${privateProjectId}`);

    expect(res.status).toBe(404);
  });

  it('Test 9.4: Anonymous GET /api/v1/public/blueprints/:projectId/documents returns manifest of documents', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/public/blueprints/${publicProjectId}/documents`);

    expect(res.status).toBe(200);
    expect(res.body.documents).toBeDefined();
    expect(Array.isArray(res.body.documents)).toBe(true);
    expect(res.body.documents).toContain('README.md');
  });

  it('Test 9.5: Anonymous GET /api/v1/public/blueprints/:projectId/documents/README.md returns rendered markdown content', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/public/blueprints/${publicProjectId}/documents/README.md`);

    expect(res.status).toBe(200);
    expect(res.body.content).toBeDefined();
    expect(typeof res.body.content).toBe('string');
    expect(res.body.content).toContain('Nainitaal Pizza Chain');
  });

  it('Test 9.6: Path traversal attempt against public documents is strictly rejected with 400', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/public/blueprints/${publicProjectId}/documents/../../etc/passwd`);

    expect(res.status).toBe(400);
  });

  it('Test 9.7: Anonymous GET /api/v1/public/blueprints/:projectId/download streams valid blueprint ZIP', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/public/blueprints/${publicProjectId}/download`)
      .responseType('blob');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/zip');
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.headers['content-disposition']).toContain('reforge-blueprint-nainitaal-pizza-chain-mobile-app.zip');

    // Verify ZIP magic bytes (PK\x03\x04 -> 0x50 0x4b 0x03 0x04)
    const buffer = Buffer.from(res.body);
    expect(buffer.length).toBeGreaterThan(100);
    expect(buffer[0]).toBe(0x50);
    expect(buffer[1]).toBe(0x4b);
    expect(buffer[2]).toBe(0x03);
    expect(buffer[3]).toBe(0x04);
  });

  it('Test 9.8: Owner can toggle project visibility between public and private via PATCH /api/v1/projects/:id', async () => {
    // 1. Toggle from public to private
    const toggleToPrivate = await request(app.getHttpServer())
      .patch(`/api/v1/projects/${publicProjectId}`)
      .set('Authorization', `Bearer ${tokenUserA}`)
      .send({ visibility: 'private' });
    expect(toggleToPrivate.status).toBe(200);
    expect(toggleToPrivate.body.project.visibility).toBe('private');

    // 2. Now unauthenticated access should return 404
    const anonymousCheck = await request(app.getHttpServer())
      .get(`/api/v1/public/blueprints/${publicProjectId}`);
    expect(anonymousCheck.status).toBe(404);

    // 3. Toggle back to public
    const toggleBackToPublic = await request(app.getHttpServer())
      .patch(`/api/v1/projects/${publicProjectId}`)
      .set('Authorization', `Bearer ${tokenUserA}`)
      .send({ visibility: 'public' });
    expect(toggleBackToPublic.status).toBe(200);
    expect(toggleBackToPublic.body.project.visibility).toBe('public');

    // 4. Now unauthenticated access works again
    const anonymousCheckPublic = await request(app.getHttpServer())
      .get(`/api/v1/public/blueprints/${publicProjectId}`);
    expect(anonymousCheckPublic.status).toBe(200);
  });

  it('Test 9.9: Non-owner cannot toggle visibility of another user project', async () => {
    const unauthorizedToggle = await request(app.getHttpServer())
      .patch(`/api/v1/projects/${publicProjectId}`)
      .set('Authorization', `Bearer ${tokenUserB}`)
      .send({ visibility: 'private' });

    expect([403, 404]).toContain(unauthorizedToggle.status);
  });
});
