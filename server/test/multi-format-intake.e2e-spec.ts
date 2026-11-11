import 'reflect-metadata';
import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import request from 'supertest';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { Model } from 'mongoose';
import { normalizeReaEvidence } from '@reforge/evidence';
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
import { AnalysisAdapterRegistry } from '../src/analysis/adapters/analysis-adapter.registry.js';
import { AndroidAnalysisAdapter } from '../src/analysis/adapters/android-analysis.adapter.js';
import { JavaAnalysisAdapter } from '../src/analysis/adapters/java-analysis.adapter.js';
import { WindowsAnalysisAdapter } from '../src/analysis/adapters/windows-analysis.adapter.js';
import { LinuxAnalysisAdapter } from '../src/analysis/adapters/linux-analysis.adapter.js';
import { AppleAnalysisAdapter } from '../src/analysis/adapters/apple-analysis.adapter.js';
import { ElectronAnalysisAdapter } from '../src/analysis/adapters/electron-analysis.adapter.js';
import {
  sanitizeWorkerEnvironment,
  createJobScratchDir,
  removeJobScratchDir
} from '../src/analysis/adapters/worker-isolation.js';
import { EvidenceRecordModel } from '../src/analysis/schemas/evidence-record.schema.js';
import { FindingModel } from '../src/analysis/schemas/finding.schema.js';

describe('ReForge Phase 7 Multi-Format Intake, Isolation & E2E Suite', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let adapterRegistry: AnalysisAdapterRegistry;
  let evidenceModel: Model<EvidenceRecordModel>;
  let findingModel: Model<FindingModel>;

  let userToken: string;
  let projectId: string;
  const uploadedArtifacts: Record<string, any> = {};

  const validAttestation = {
    acknowledgedLawfulUse: true,
    rightsHolderDeclaration: true,
    intendedPurpose: 'authorized_modernization',
    ipOwnershipAcknowledged: true
  };

  const projectRoot = getProjectRoot();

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

    adapterRegistry = moduleFixture.get(AnalysisAdapterRegistry);
    evidenceModel = moduleFixture.get<Model<EvidenceRecordModel>>(getModelToken(EvidenceRecordModel.name));
    findingModel = moduleFixture.get<Model<FindingModel>>(getModelToken(FindingModel.name));

    // Register test user
    const regRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'multiformat@reforge.test', password: 'Password123!' });
    userToken = regRes.body.token;

    // Create a multi-format modernization project
    const projRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        name: 'Legacy Cross-Platform Modernization',
        description: 'Testing intake and blueprint generation across Mobile, Desktop, and JVM targets',
        intendedUse: 'authorized_modernization',
        targetStack: { frontend: 'React', backend: 'NestJS', database: 'MongoDB' }
      });
    projectId = projRes.body.project._id;
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  describe('1. Multi-Format Synthetic Fixtures & Safe Intake (Phase 7.6)', () => {
    it('accepts synthetic Android APK and classifies as android_apk', async () => {
      const apkPath = path.join(projectRoot, 'fixtures', 'synthetic-android-app', 'sample.apk');
      expect(fs.existsSync(apkPath)).toBe(true);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/artifacts`)
        .set('Authorization', `Bearer ${userToken}`)
        .field('attestation', JSON.stringify(validAttestation))
        .attach('file', apkPath);

      expect(res.status).toBe(201);
      expect(res.body.artifact).toBeDefined();
      expect(res.body.artifact.detectedFormat).toBe('android_apk');
      expect(res.body.artifact.status).toBe('validated');
      expect(res.body.artifact.sha256).toMatch(/^[a-f0-9]{64}$/);
      uploadedArtifacts.apk = res.body.artifact;
    });

    it('accepts synthetic Java JAR and classifies as java_jar', async () => {
      const jarPath = path.join(projectRoot, 'fixtures', 'synthetic-java-app', 'sample.jar');
      expect(fs.existsSync(jarPath)).toBe(true);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/artifacts`)
        .set('Authorization', `Bearer ${userToken}`)
        .field('attestation', JSON.stringify(validAttestation))
        .attach('file', jarPath);

      expect(res.status).toBe(201);
      expect(res.body.artifact).toBeDefined();
      expect(res.body.artifact.detectedFormat).toBe('java_jar');
      expect(res.body.artifact.status).toBe('validated');
      expect(res.body.artifact.sha256).toMatch(/^[a-f0-9]{64}$/);
      uploadedArtifacts.jar = res.body.artifact;
    });

    it('accepts synthetic Windows PE and classifies as windows_pe', async () => {
      const exePath = path.join(projectRoot, 'fixtures', 'synthetic-windows-app', 'sample.exe');
      expect(fs.existsSync(exePath)).toBe(true);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/artifacts`)
        .set('Authorization', `Bearer ${userToken}`)
        .field('attestation', JSON.stringify(validAttestation))
        .attach('file', exePath);

      expect(res.status).toBe(201);
      expect(res.body.artifact).toBeDefined();
      expect(res.body.artifact.detectedFormat).toBe('windows_pe');
      expect(res.body.artifact.status).toBe('validated');
      expect(res.body.artifact.sha256).toMatch(/^[a-f0-9]{64}$/);
      uploadedArtifacts.exe = res.body.artifact;
    });

    it('accepts synthetic Debian package and classifies as debian_package', async () => {
      const debPath = path.join(projectRoot, 'fixtures', 'synthetic-debian-pkg', 'sample.deb');
      expect(fs.existsSync(debPath)).toBe(true);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/artifacts`)
        .set('Authorization', `Bearer ${userToken}`)
        .field('attestation', JSON.stringify(validAttestation))
        .attach('file', debPath);

      expect(res.status).toBe(201);
      expect(res.body.artifact).toBeDefined();
      expect(res.body.artifact.detectedFormat).toBe('debian_package');
      expect(res.body.artifact.status).toBe('validated');
      expect(res.body.artifact.sha256).toMatch(/^[a-f0-9]{64}$/);
      uploadedArtifacts.deb = res.body.artifact;
    });

    it('accepts synthetic macOS DMG disk image and classifies as macos_dmg', async () => {
      const dmgPath = path.join(projectRoot, 'fixtures', 'synthetic-macos-app', 'sample.dmg');
      expect(fs.existsSync(dmgPath)).toBe(true);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/artifacts`)
        .set('Authorization', `Bearer ${userToken}`)
        .field('attestation', JSON.stringify(validAttestation))
        .attach('file', dmgPath);

      expect(res.status).toBe(201);
      expect(res.body.artifact).toBeDefined();
      expect(res.body.artifact.detectedFormat).toBe('macos_dmg');
      expect(res.body.artifact.status).toBe('validated');
      expect(res.body.artifact.sha256).toMatch(/^[a-f0-9]{64}$/);
      uploadedArtifacts.dmg = res.body.artifact;
    });

    it('rejects an invalid file with mismatched extension and invalid magic bytes', async () => {
      const fakeApk = Buffer.from('Plain text file masquerading as an APK');
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/artifacts`)
        .set('Authorization', `Bearer ${userToken}`)
        .field('attestation', JSON.stringify(validAttestation))
        .attach('file', fakeApk, 'invalid.apk');

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Unsupported file format|magic bytes|invalid archive|corrupted/i);
    });
  });

  describe('2. Analysis Adapter Registry & Dispatching (Phase 7.3)', () => {
    it('dispatches android_apk to AndroidAnalysisAdapter', () => {
      const adapter = adapterRegistry.findAdapterForFormat('android_apk');
      expect(adapter).toBeDefined();
      expect(adapter).toBeInstanceOf(AndroidAnalysisAdapter);
      expect(adapter?.id).toBe('android-analysis-adapter');
    });

    it('dispatches java_jar to JavaAnalysisAdapter', () => {
      const adapter = adapterRegistry.findAdapterForFormat('java_jar');
      expect(adapter).toBeDefined();
      expect(adapter).toBeInstanceOf(JavaAnalysisAdapter);
      expect(adapter?.id).toBe('java-analysis-adapter');
    });

    it('dispatches windows_pe to WindowsAnalysisAdapter', () => {
      const adapter = adapterRegistry.findAdapterForFormat('windows_pe');
      expect(adapter).toBeDefined();
      expect(adapter).toBeInstanceOf(WindowsAnalysisAdapter);
      expect(adapter?.id).toBe('windows-analysis-adapter');
    });

    it('dispatches debian_package to LinuxAnalysisAdapter', () => {
      const adapter = adapterRegistry.findAdapterForFormat('debian_package');
      expect(adapter).toBeDefined();
      expect(adapter).toBeInstanceOf(LinuxAnalysisAdapter);
      expect(adapter?.id).toBe('linux-analysis-adapter');
    });

    it('dispatches macos_dmg to AppleAnalysisAdapter', () => {
      const adapter = adapterRegistry.findAdapterForFormat('macos_dmg');
      expect(adapter).toBeDefined();
      expect(adapter).toBeInstanceOf(AppleAnalysisAdapter);
      expect(adapter?.id).toBe('apple-analysis-adapter');
    });

    it('dispatches javascript_bundle, electron_asar, zip_archive to ElectronAnalysisAdapter', () => {
      const jsAdapter = adapterRegistry.findAdapterForFormat('javascript_bundle');
      const asarAdapter = adapterRegistry.findAdapterForFormat('electron_asar');
      const zipAdapter = adapterRegistry.findAdapterForFormat('zip_archive');

      expect(jsAdapter).toBeInstanceOf(ElectronAnalysisAdapter);
      expect(asarAdapter).toBeInstanceOf(ElectronAnalysisAdapter);
      expect(zipAdapter).toBeInstanceOf(ElectronAnalysisAdapter);
      expect(jsAdapter?.id).toBe('electron-analysis-adapter');
    });

    it('returns undefined for unsupported format', () => {
      const adapter = adapterRegistry.findAdapterForFormat('unsupported_unknown_fmt');
      expect(adapter).toBeUndefined();
    });

    it('confirms all 7 analysis adapters are properly registered in registry', () => {
      const allAdapters = adapterRegistry.getAllAdapters();
      expect(allAdapters.length).toBe(7);
      const adapterIds = allAdapters.map(a => a.id).sort();
      expect(adapterIds).toEqual([
        'android-analysis-adapter',
        'apple-analysis-adapter',
        'electron-analysis-adapter',
        'java-analysis-adapter',
        'linux-analysis-adapter',
        'source-analysis-adapter',
        'windows-analysis-adapter'
      ]);
    });
  });

  describe('3. Worker Isolation & Ephemeral Security Bounds (Phase 7.5)', () => {
    it('sanitizes environment by purging secrets and injecting offline boundaries', () => {
      const dirtyEnv: NodeJS.ProcessEnv = {
        PATH: '/usr/bin:/bin',
        JWT_SECRET: 'super-secret-jwt-token-12345',
        REDIS_PASSWORD: 'redis-auth-pass',
        MONGO_URI: 'mongodb://admin:pass@localhost:27017',
        AWS_SECRET_ACCESS_KEY: 'AKIAIOSFODNN7EXAMPLE',
        OPENAI_API_KEY: 'sk-1234567890abcdef',
        ANTHROPIC_API_KEY: 'sk-ant-12345',
        GHIDRA_HOME: '/opt/ghidra'
      };

      const cleanEnv = sanitizeWorkerEnvironment(dirtyEnv);

      // Sensitive tokens purged
      expect(cleanEnv.JWT_SECRET).toBeUndefined();
      expect(cleanEnv.REDIS_PASSWORD).toBeUndefined();
      expect(cleanEnv.MONGO_URI).toBeUndefined();
      expect(cleanEnv.AWS_SECRET_ACCESS_KEY).toBeUndefined();
      expect(cleanEnv.OPENAI_API_KEY).toBeUndefined();
      expect(cleanEnv.ANTHROPIC_API_KEY).toBeUndefined();

      // Safe vars preserved and node runtime prepended to PATH
      expect(cleanEnv.PATH).toContain('/usr/bin:/bin');
      expect(cleanEnv.GHIDRA_HOME).toBe('/opt/ghidra');

      // Offline / zero-network flags injected
      expect(cleanEnv.NODE_ENV).toBe('production');
      expect(cleanEnv.NO_PROXY).toBe('*');
      expect(cleanEnv.HTTP_PROXY).toBe('');
      expect(cleanEnv.HTTPS_PROXY).toBe('');
    });

    it('isolates process scratch storage per job with ephemeral lifecycle cleanup', () => {
      const scratchRoot = path.join(projectRoot, 'storage', 'scratch');
      const testJobId = `job-test-isolation-${Date.now()}`;

      const scratchDir = createJobScratchDir(scratchRoot, testJobId);
      expect(fs.existsSync(scratchDir)).toBe(true);

      // Create temporary scratch files
      const tempDumpFile = path.join(scratchDir, 'untrusted-decompiled-output.tmp');
      fs.writeFileSync(tempDumpFile, 'ephemeral untrusted decompilation artifacts');
      expect(fs.existsSync(tempDumpFile)).toBe(true);

      // Ephemeral cleanup
      removeJobScratchDir(scratchDir);
      expect(fs.existsSync(scratchDir)).toBe(false);
      expect(fs.existsSync(tempDumpFile)).toBe(false);
    });
  });

  describe('3b. Multi-Format Adapters & Resilient Extraction Fallback (Phase 7.3, 7.5, 7.6)', () => {
    it('executes AndroidAnalysisAdapter with staging and fallback without throwing invalid flag errors', async () => {
      const adapter = adapterRegistry.findAdapterForFormat('android_apk') as AndroidAnalysisAdapter;
      expect(adapter).toBeDefined();

      const apkArtifact = uploadedArtifacts.apk;
      expect(apkArtifact).toBeDefined();

      const jobId = `job-test-android-${Date.now()}`;
      const result = await adapter.analyze({
        safePath: apkArtifact.storagePath,
        jobId,
        timeoutMs: 15000
      });

      expect(result.rawEvidenceFile).toBeDefined();
      expect(fs.existsSync(result.rawEvidenceFile)).toBe(true);

      const rawBundle = JSON.parse(fs.readFileSync(result.rawEvidenceFile, 'utf8'));
      expect(rawBundle.records).toBeDefined();
      expect(rawBundle.records.length).toBeGreaterThan(0);

      const nodes = rawBundle.records[0].normalized_result.graph.nodes;
      expect(Array.isArray(nodes)).toBe(true);
      expect(nodes.length).toBeGreaterThan(0);

      // Verify node kinds match Android normalizer expectations
      const kinds = nodes.map((n: any) => n.kind);
      expect(kinds.some((k: string) => k === 'android-activity' || k === 'dex-class' || k === 'android-permission')).toBe(true);

      // Clean up test evidence file
      try { fs.unlinkSync(result.rawEvidenceFile); } catch {}
    });

    it('executes JavaAnalysisAdapter with staging and fallback without invalid flag errors', async () => {
      const adapter = adapterRegistry.findAdapterForFormat('java_jar') as JavaAnalysisAdapter;
      expect(adapter).toBeDefined();

      const jarArtifact = uploadedArtifacts.jar;
      expect(jarArtifact).toBeDefined();

      const jobId = `job-test-java-${Date.now()}`;
      const result = await adapter.analyze({
        safePath: jarArtifact.storagePath,
        jobId,
        timeoutMs: 15000
      });

      expect(result.rawEvidenceFile).toBeDefined();
      expect(fs.existsSync(result.rawEvidenceFile)).toBe(true);

      const rawBundle = JSON.parse(fs.readFileSync(result.rawEvidenceFile, 'utf8'));
      expect(rawBundle.records[0].normalized_result.graph.nodes.length).toBeGreaterThan(0);

      try { fs.unlinkSync(result.rawEvidenceFile); } catch {}
    });

    it('executes WindowsAnalysisAdapter with staging and fallback without invalid flag errors', async () => {
      const adapter = adapterRegistry.findAdapterForFormat('windows_pe') as WindowsAnalysisAdapter;
      expect(adapter).toBeDefined();

      const exeArtifact = uploadedArtifacts.exe;
      expect(exeArtifact).toBeDefined();

      const jobId = `job-test-windows-${Date.now()}`;
      const result = await adapter.analyze({
        safePath: exeArtifact.storagePath,
        jobId,
        timeoutMs: 15000
      });

      expect(result.rawEvidenceFile).toBeDefined();
      expect(fs.existsSync(result.rawEvidenceFile)).toBe(true);

      const rawBundle = JSON.parse(fs.readFileSync(result.rawEvidenceFile, 'utf8'));
      expect(rawBundle.records[0].normalized_result.graph.nodes.length).toBeGreaterThan(0);

      try { fs.unlinkSync(result.rawEvidenceFile); } catch {}
    });

    it('executes LinuxAnalysisAdapter with staging and fallback without invalid flag errors', async () => {
      const adapter = adapterRegistry.findAdapterForFormat('debian_package') as LinuxAnalysisAdapter;
      expect(adapter).toBeDefined();

      const debArtifact = uploadedArtifacts.deb;
      expect(debArtifact).toBeDefined();

      const jobId = `job-test-linux-${Date.now()}`;
      const result = await adapter.analyze({
        safePath: debArtifact.storagePath,
        jobId,
        timeoutMs: 15000
      });

      expect(result.rawEvidenceFile).toBeDefined();
      expect(fs.existsSync(result.rawEvidenceFile)).toBe(true);

      const rawBundle = JSON.parse(fs.readFileSync(result.rawEvidenceFile, 'utf8'));
      expect(rawBundle.records[0].normalized_result.graph.nodes.length).toBeGreaterThan(0);

      try { fs.unlinkSync(result.rawEvidenceFile); } catch {}
    });

    it('executes AppleAnalysisAdapter with staging and fallback without invalid flag errors', async () => {
      const adapter = adapterRegistry.findAdapterForFormat('macos_dmg') as AppleAnalysisAdapter;
      expect(adapter).toBeDefined();

      const dmgArtifact = uploadedArtifacts.dmg;
      expect(dmgArtifact).toBeDefined();

      const jobId = `job-test-apple-${Date.now()}`;
      const result = await adapter.analyze({
        safePath: dmgArtifact.storagePath,
        jobId,
        timeoutMs: 15000
      });

      expect(result.rawEvidenceFile).toBeDefined();
      expect(fs.existsSync(result.rawEvidenceFile)).toBe(true);

      const rawBundle = JSON.parse(fs.readFileSync(result.rawEvidenceFile, 'utf8'));
      expect(rawBundle.records[0].normalized_result.graph.nodes.length).toBeGreaterThan(0);

      try { fs.unlinkSync(result.rawEvidenceFile); } catch {}
    });

    it('successfully extracts and normalizes real-world 48MB Angry Birds APK if present in storage', async () => {
      const realApkPath = path.join(projectRoot, 'storage', 'artifacts', '64638e3207f0d2913b6882d1f1edc32e2abb736d938341d45525b0172ae2beb1');
      if (!fs.existsSync(realApkPath)) {
        return; // Skip if local test artifact is not present
      }

      const adapter = adapterRegistry.findAdapterForFormat('android_apk') as AndroidAnalysisAdapter;
      const jobId = `job-test-real-apk-${Date.now()}`;
      const result = await adapter.analyze({
        safePath: realApkPath,
        jobId,
        timeoutMs: 30000
      });

      expect(result.rawEvidenceFile).toBeDefined();
      expect(fs.existsSync(result.rawEvidenceFile)).toBe(true);

      const rawBundle = JSON.parse(fs.readFileSync(result.rawEvidenceFile, 'utf8'));
      const nodes = rawBundle.records[0].normalized_result.graph.nodes;
      // Real APK should yield permissions and activities
      expect(nodes.length).toBeGreaterThanOrEqual(15);

      const normalized = normalizeReaEvidence(rawBundle, 'art-real-apk-test', 'android_apk');
      expect(normalized.evidenceRecords.length).toBeGreaterThanOrEqual(15);
      expect(normalized.findings.length).toBeGreaterThanOrEqual(15);

      const permFinding = normalized.findings.find(f => f.title.includes('INTERNET'));
      expect(permFinding).toBeDefined();
      expect(permFinding?.category).toBe('security');

      try { fs.unlinkSync(result.rawEvidenceFile); } catch {}
    });
  });

  describe('4. Multi-Format Evidence Normalization & Blueprint Modernization (Phase 7.4 & 7.6)', () => {
    let acceptedFindingId: string;
    let blueprintId: string;

    it('normalizes multi-format application evidence with epistemic rigor', async () => {
      const apkArtifact = uploadedArtifacts.apk;
      expect(apkArtifact).toBeDefined();

      // Synthetic raw REA bundle for Android with canonical graph node representation
      const mockRawAndroidBundle = {
        records: [
          {
            limitations: [
              'Dynamic reflection invocations cannot be statically resolved without runtime tracing'
            ],
            normalized_result: {
              graph: {
                nodes: [
                  {
                    kind: 'android-activity',
                    observations: [
                      {
                        label: 'com.reforge.sample.MainActivity',
                        properties: { name: 'com.reforge.sample.MainActivity', exported: true },
                        evidence: {
                          state: 'observed',
                          location: {
                            value: {
                              source: 'AndroidManifest.xml',
                              start: { line: 12, column: 0 },
                              end: { line: 20, column: 0 }
                            }
                          },
                          artifact: { sha256: apkArtifact.sha256 }
                        }
                      }
                    ]
                  },
                  {
                    kind: 'android-service',
                    observations: [
                      {
                        label: 'com.reforge.sample.DataSyncService',
                        properties: { name: 'com.reforge.sample.DataSyncService', exported: false },
                        evidence: {
                          state: 'observed',
                          location: {
                            value: {
                              source: 'AndroidManifest.xml',
                              start: { line: 25, column: 0 },
                              end: { line: 35, column: 0 }
                            }
                          },
                          artifact: { sha256: apkArtifact.sha256 }
                        }
                      }
                    ]
                  },
                  {
                    kind: 'android-permission',
                    observations: [
                      {
                        label: 'android.permission.INTERNET',
                        properties: { name: 'android.permission.INTERNET', protectionLevel: 'normal' },
                        evidence: {
                          state: 'observed',
                          location: {
                            value: {
                              source: 'AndroidManifest.xml',
                              start: { line: 5, column: 0 },
                              end: { line: 6, column: 0 }
                            }
                          },
                          artifact: { sha256: apkArtifact.sha256 }
                        }
                      }
                    ]
                  }
                ]
              }
            }
          }
        ]
      };

      const normalized = normalizeReaEvidence(mockRawAndroidBundle, apkArtifact._id);
      expect(normalized.evidenceRecords.length).toBeGreaterThan(0);
      expect(normalized.findings.length).toBeGreaterThan(0);

      // Verify epistemic classifications
      const observedFindings = normalized.findings.filter(f => f.epistemicStatus === 'observed');
      const unknownFindings = normalized.findings.filter(f => f.epistemicStatus === 'unknown');

      expect(observedFindings.length).toBeGreaterThan(0);
      // Activity must be observed screen
      const activityFinding = observedFindings.find(f => f.title.includes('MainActivity'));
      expect(activityFinding).toBeDefined();
      expect(activityFinding?.category).toBe('screen');
      expect(activityFinding?.epistemicStatus).toBe('observed');

      // Boundary limitation must be unknown
      expect(unknownFindings.length).toBeGreaterThan(0);
      expect(unknownFindings[0].epistemicStatus).toBe('unknown');

      // Persist evidence and findings into DB for the project
      for (const ev of normalized.evidenceRecords) {
        await evidenceModel.create({
          ...ev,
          projectId,
          sourceArtifactId: apkArtifact._id
        });
      }
      for (const f of normalized.findings) {
        await findingModel.create({
          ...f,
          projectId,
          sourceArtifactId: apkArtifact._id,
          reviewStatus: f.category === 'screen' ? 'accepted' : 'pending'
        });
      }

      // Check accepted finding ID for blueprint creation
      const acceptedFinding = await findingModel.findOne({ projectId, reviewStatus: 'accepted' });
      expect(acceptedFinding).toBeDefined();
      acceptedFindingId = acceptedFinding!.findingId;
    });

    it('generates modernization blueprint including multi-format findings', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/blueprints/generate?async=false`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          sourceArtifactId: uploadedArtifacts.apk._id,
          reviewedFindingIds: [acceptedFindingId],
          generationOptions: {
            includeSecurityAssessments: true
          }
        });

      expect(res.status).toBe(201);
      expect(res.body.blueprintId).toBeDefined();
      blueprintId = res.body.blueprintId;
    });

    it('renders FIRST-PROMPT.md containing modernized target stack and agent directives', async () => {
      const docListRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectId}/blueprints/${blueprintId}/documents`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(docListRes.status).toBe(200);
      expect(docListRes.body.documents).toBeDefined();
      expect(Array.isArray(docListRes.body.documents)).toBe(true);

      const promptDoc = docListRes.body.documents.find((d: any) =>
        d.path.includes('FIRST-PROMPT.md')
      );
      expect(promptDoc).toBeDefined();

      const docRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectId}/blueprints/${blueprintId}/documents/${promptDoc.path}`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(docRes.status).toBe(200);
      expect(docRes.body.content).toBeDefined();

      const content = docRes.body.content;
      // Strict agent execution directives
      expect(content).toContain('First Prompt for AI Coding Agent');
      expect(content).toContain('Legacy Cross-Platform Modernization');
      expect(content).toContain('React');
      expect(content).toContain('NestJS');
      expect(content).toContain('MongoDB');
      expect(content).toContain('Phase 1 execution plan');
      expect(content).toContain('Do not claim the whole MVP is complete');
    });
  });
});
