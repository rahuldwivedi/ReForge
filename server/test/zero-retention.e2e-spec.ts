import 'reflect-metadata';
import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { Model } from 'mongoose';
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
import { BlueprintService } from '../src/blueprint/blueprint.service.js';
import { SourceArtifact, SourceArtifactDocument } from '../src/sources/schemas/source-artifact.schema.js';
import { FindingModel, FindingDocument } from '../src/analysis/schemas/finding.schema.js';
import { EvidenceRecordModel, EvidenceRecordDocument } from '../src/analysis/schemas/evidence-record.schema.js';
import { getRedisConnectionConfig, getProjectRoot } from '../src/jobs/redis-connection.js';
import { buildTestZip } from './helpers/zip-builder.js';

describe('Phase 11: Ephemeral Binary Ingestion & Zero-Retention Storage Architecture', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let blueprintService: BlueprintService;
  let artifactModel: Model<SourceArtifactDocument>;
  let findingModel: Model<FindingDocument>;
  let evidenceModel: Model<EvidenceRecordDocument>;

  let userToken: string;
  let userId: string;
  let projectId: string;
  let artifactId: string;
  let artifactSha256: string;
  let originalStoragePath: string;
  let analysisJobId: string;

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

    blueprintService = app.get(BlueprintService);
    artifactModel = app.get(getModelToken(SourceArtifact.name));
    findingModel = app.get(getModelToken(FindingModel.name));
    evidenceModel = app.get(getModelToken(EvidenceRecordModel.name));

    // Register User
    const regRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'zeroretention@reforge.test', password: 'password123' });
    userToken = regRes.body.token;
    userId = regRes.body.user.id || regRes.body.user._id;

    // Create Project
    const projRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        name: 'Zero-Retention Verified Project',
        description: 'Verifying ephemeral storage unlinking and epistemic retention'
      });
    projectId = projRes.body.project._id;
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('Step 1: Uploads application binary and stages physical CAS file in storage/artifacts', async () => {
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

    const uploadRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/artifacts`)
      .set('Authorization', `Bearer ${userToken}`)
      .field('attestation', JSON.stringify(validAttestation))
      .attach('file', fixtureZip, 'zero-retention-test.zip');

    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.artifact).toBeDefined();

    artifactId = uploadRes.body.artifact._id;
    artifactSha256 = uploadRes.body.artifact.sha256;
    originalStoragePath = uploadRes.body.artifact.storagePath;

    // Verify initial storageState is 'stored'
    const dbArtifact = await artifactModel.findById(artifactId).exec();
    expect(dbArtifact).toBeDefined();
    expect(dbArtifact?.storageState).toBe('stored');
    expect(dbArtifact?.purgedAt).toBeUndefined();

    // Verify file exists on disk prior to analysis
    expect(originalStoragePath).toBeDefined();
    expect(fs.existsSync(originalStoragePath)).toBe(true);
  });

  it('Step 2: Analysis worker processes AST, normalizes evidence, and purges the physical file', async () => {
    const jobRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/jobs`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        sourceArtifactId: artifactId,
        kind: 'analysis.run',
        idempotencyKey: 'zero-retention-job-001'
      });

    expect(jobRes.status).toBe(201);
    analysisJobId = jobRes.body.job.jobId;

    // Poll until BullMQ worker completes
    let finalJob: any;
    for (let i = 0; i < 40; i++) {
      const checkRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectId}/jobs/${analysisJobId}`)
        .set('Authorization', `Bearer ${userToken}`);

      if (checkRes.body.job.status === 'completed' || checkRes.body.job.status === 'failed') {
        finalJob = checkRes.body.job;
        break;
      }
      await new Promise((r) => setTimeout(r, 400));
    }

    expect(finalJob).toBeDefined();
    expect(finalJob.status).toBe('completed');
    expect(finalJob.progressPercent).toBe(100);

    // Verify zero-retention audit log in BullMQ job
    const purgeLog = finalJob.logs.find((log: string) => log.includes('Zero-retention policy: raw binary purged from storage'));
    expect(purgeLog).toBeDefined();
  });

  it('Step 3: Confirms raw binary is unlinked from disk and artifact marked purged in MongoDB', async () => {
    // 1. Verify physical file is unlinked from storage
    expect(fs.existsSync(originalStoragePath)).toBe(false);

    // 2. Verify MongoDB SourceArtifact record is updated
    const updatedArtifact = await artifactModel.findById(artifactId).exec();
    expect(updatedArtifact).toBeDefined();
    expect(updatedArtifact?.storageState).toBe('purged');
    expect(updatedArtifact?.purgedAt).toBeDefined();
    expect(updatedArtifact?.purgedAt instanceof Date).toBe(true);
    expect(updatedArtifact?.storagePath).toBeUndefined();

    // 3. Verify epistemic provenance remains intact in MongoDB
    const findings = await findingModel.find({ projectId, sourceArtifactId: artifactId }).exec();
    const evidence = await evidenceModel.find({ projectId, sourceArtifactId: artifactId }).exec();

    expect(findings.length).toBeGreaterThan(0);
    expect(evidence.length).toBeGreaterThan(0);

    // Accept at least one finding for blueprint generation
    await findingModel.updateMany({ projectId }, { $set: { reviewStatus: 'accepted' } }).exec();
  });

  it('Step 4: Download endpoint rejects request for purged source binary with HTTP 400', async () => {
    const downloadRes = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/artifacts/${artifactId}/download`)
      .set('Authorization', `Bearer ${userToken}`);

    expect(downloadRes.status).toBe(400);
    expect(downloadRes.body.message).toContain('zero-retention policy');
  });

  it('Step 5: BlueprintService synthesizes blueprint successfully from normalized graph without physical binary', async () => {
    const acceptedFindings = await findingModel.find({ projectId, reviewStatus: 'accepted' }).exec();

    const blueprintResult = await blueprintService.generateBlueprint(userId, projectId, {
      sourceArtifactId: artifactId,
      reviewedFindingIds: acceptedFindings.map(f => f.findingId),
      intendedUse: 'authorized modernization',
      targetStack: {
        frontend: 'React + TypeScript',
        backend: 'Node.js Express',
        database: 'PostgreSQL'
      }
    });

    expect(blueprintResult).toBeDefined();
    expect(blueprintResult.blueprint.blueprintId).toBeDefined();
    expect(blueprintResult.blueprint.source.sha256).toBe(artifactSha256);
    expect(blueprintResult.qualityReport).toBeDefined();
  });

  it('Step 6: Deleting purged artifact cascades findings/blueprints cleanly without unhandled filesystem ENOENT', async () => {
    const deleteRes = await request(app.getHttpServer())
      .delete(`/api/v1/projects/${projectId}/artifacts/${artifactId}`)
      .set('Authorization', `Bearer ${userToken}`);

    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.artifact.status).toBe('deleted');

    // Confirm cascaded deletion of findings and evidence
    const remainingFindings = await findingModel.find({ projectId, sourceArtifactId: artifactId }).exec();
    expect(remainingFindings.length).toBe(0);
  });
});
