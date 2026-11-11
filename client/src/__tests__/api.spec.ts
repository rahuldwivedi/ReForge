import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { api } from '../services/api.js';

describe('API Client', () => {
  const mockToken = 'test-jwt-token';
  const mockUser = { id: 'user-123', email: 'test@reforge.test', role: 'user' };
  const mockProject = {
    _id: 'proj-123',
    name: 'Test Project',
    slug: 'test-project',
    description: 'Test',
    targetStack: { frontend: 'React', backend: 'NestJS', database: 'MongoDB' },
    intendedUse: 'authorized_modernization',
    visibility: 'private',
    status: 'active',
    createdAt: '2024-01-01T00:00:00.000Z'
  };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Authentication', () => {
    it('register: sends correct request and returns typed response', async () => {
      const mockResponse = { user: mockUser, token: mockToken };
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResponse)
      });

      const result = await api.register('test@reforge.test', 'password123');

      expect(global.fetch).toHaveBeenCalledWith('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'test@reforge.test', password: 'password123' })
      });
      expect(result).toEqual(mockResponse);
      expect(result.token).toBe(mockToken);
      expect(result.user.email).toBe('test@reforge.test');
    });

    it('register: throws on error response', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        text: () => Promise.resolve(JSON.stringify({ message: 'Email already exists' })),
        json: () => Promise.resolve({ message: 'Email already exists' })
      });

      await expect(api.register('test@reforge.test', 'password123')).rejects.toThrow('Email already exists');
    });

    it('login: sends correct request and returns typed response', async () => {
      const mockResponse = { user: mockUser, token: mockToken };
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResponse)
      });

      const result = await api.login('test@reforge.test', 'password123');

      expect(global.fetch).toHaveBeenCalledWith('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'test@reforge.test', password: 'password123' })
      });
      expect(result).toEqual(mockResponse);
    });

    it('login: throws on error response', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        text: () => Promise.resolve(JSON.stringify({ message: 'Invalid credentials' })),
        json: () => Promise.resolve({ message: 'Invalid credentials' })
      });

      await expect(api.login('test@reforge.test', 'wrong')).rejects.toThrow('Invalid credentials');
    });

    it('getMe: attaches Authorization header', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ user: mockUser })
      });

      await api.getMe(mockToken);

      expect(global.fetch).toHaveBeenCalledWith('/api/v1/me', {
        headers: { Authorization: `Bearer ${mockToken}` }
      });
    });
  });

  describe('Projects', () => {
    it('listProjects: attaches token and returns typed projects', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ projects: [mockProject] })
      });

      const result = await api.listProjects(mockToken);

      expect(global.fetch).toHaveBeenCalledWith('/api/v1/projects', {
        headers: { Authorization: `Bearer ${mockToken}` }
      });
      expect(result.projects).toHaveLength(1);
      expect(result.projects[0].name).toBe('Test Project');
    });

    it('createProject: sends correct payload with typed data', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ project: mockProject })
      });

      const input = {
        name: 'New Project',
        description: 'A test project',
        intendedUse: 'authorized_modernization',
        targetStack: { frontend: 'React', backend: 'NestJS', database: 'MongoDB' }
      };

      const result = await api.createProject(mockToken, input);

      expect(global.fetch).toHaveBeenCalledWith('/api/v1/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockToken}`
        },
        body: JSON.stringify(input)
      });
      expect(result.project).toEqual(mockProject);
    });

    it('getProject: fetches single project', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ project: mockProject })
      });

      const result = await api.getProject(mockToken, 'proj-123');

      expect(global.fetch).toHaveBeenCalledWith('/api/v1/projects/proj-123', {
        headers: { Authorization: `Bearer ${mockToken}` }
      });
      expect(result.project._id).toBe('proj-123');
    });

    it('deleteProject: sends DELETE request', async () => {
      global.fetch = vi.fn().mockResolvedValue({ ok: true });

      await api.deleteProject(mockToken, 'proj-123');

      expect(global.fetch).toHaveBeenCalledWith('/api/v1/projects/proj-123', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${mockToken}` }
      });
    });
  });

  describe('Capabilities', () => {
    it('getCapabilities: no auth required, returns typed capabilities', async () => {
      const mockCapabilities = {
        engine: 'REA',
        engineVersion: '6.9.0',
        ready: true,
        supportedFormats: [],
        systemStatus: { dockerAvailable: true, isolationMode: 'process', maxFileSizeMb: 500, externalLlmEnabled: false, redisConnected: true }
      };
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockCapabilities)
      });

      const result = await api.getCapabilities();

      expect(global.fetch).toHaveBeenCalledWith('/api/v1/capabilities');
      expect(result.engine).toBe('REA');
      expect(result.ready).toBe(true);
    });
  });

  describe('Artifacts', () => {
    it('uploadArtifact: sends FormData with file and attestation', async () => {
      const mockArtifact = {
        _id: 'artifact-123',
        projectId: 'proj-123',
        ownerId: 'user-123',
        originalFilename: 'test.zip',
        sizeBytes: 1024,
        sha256: 'a'.repeat(64),
        detectedFormat: 'zip_archive',
        status: 'stored',
        entryCount: 5,
        uncompressedSizeBytes: 2048,
        createdAt: '2024-01-01T00:00:00.000Z'
      };
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ artifact: mockArtifact, message: 'Uploaded' })
      });

      const file = new File(['test'], 'test.zip', { type: 'application/zip' });
      const attestation = {
        acknowledgedLawfulUse: true,
        rightsHolderDeclaration: true,
        intendedPurpose: 'authorized_modernization',
        ipOwnershipAcknowledged: true
      };

      const result = await api.uploadArtifact(mockToken, 'proj-123', file, attestation);

      expect(global.fetch).toHaveBeenCalledWith('/api/v1/projects/proj-123/artifacts', {
        method: 'POST',
        headers: { Authorization: `Bearer ${mockToken}` },
        body: expect.any(FormData)
      });
      expect(result.artifact._id).toBe('artifact-123');
    });
  });

  describe('Jobs', () => {
    it('createJob: sends correct payload', async () => {
      const mockJob = {
        jobId: 'job-123',
        projectId: 'proj-123',
        sourceArtifactId: 'artifact-123',
        kind: 'analysis.run',
        status: 'queued' as const,
        stage: 'preflight',
        idempotencyKey: 'key-123',
        progressPercent: 0,
        currentMilestone: 'Job created',
        logs: [],
        createdAt: '2024-01-01T00:00:00.000Z'
      };
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ job: mockJob, message: 'Job created' })
      });

      const result = await api.createJob(mockToken, 'proj-123', { sourceArtifactId: 'artifact-123' });

      expect(global.fetch).toHaveBeenCalledWith('/api/v1/projects/proj-123/jobs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockToken}`
        },
        body: JSON.stringify({ sourceArtifactId: 'artifact-123' })
      });
      expect(result.job.jobId).toBe('job-123');
    });

    it('cancelJob: sends POST to cancel endpoint', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ job: { status: 'canceled' } })
      });

      await api.cancelJob(mockToken, 'proj-123', 'job-123');

      expect(global.fetch).toHaveBeenCalledWith('/api/v1/projects/proj-123/jobs/job-123/cancel', {
        method: 'POST',
        headers: { Authorization: `Bearer ${mockToken}` }
      });
    });
  });

  describe('Investigation & Findings', () => {
    it('getInvestigationSummary: returns typed summary', async () => {
      const mockSummary = {
        projectId: 'proj-123',
        counts: { totalFindings: 10, observed: 5, inferred: 3, proposed: 1, unknown: 1, byCategory: { feature: 2, api: 3, screen: 1, data_entity: 1, workflow: 1, security: 2 }, evidenceCount: 8 },
        preflight: { ready: true, version: '6.9.0', diagnostics: [] },
        limitations: []
      };
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockSummary)
      });

      const result = await api.getInvestigationSummary(mockToken, 'proj-123');

      expect(result.counts.totalFindings).toBe(10);
      expect(result.preflight.ready).toBe(true);
    });

    it('listFindings: builds query params correctly', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ findings: [] })
      });

      await api.listFindings(mockToken, 'proj-123', { category: 'feature', epistemicStatus: 'observed', reviewStatus: 'accepted', search: 'test' });

      expect(global.fetch).toHaveBeenCalledWith('/api/v1/projects/proj-123/findings?category=feature&epistemicStatus=observed&reviewStatus=accepted&search=test', {
        headers: { Authorization: `Bearer ${mockToken}` }
      });
    });
  });

  describe('Blueprint', () => {
    it('generateBlueprint: sends correct payload', async () => {
      const mockResult = { blueprintId: 'BP-0001', quality: { passed: true, errors: [], warnings: [] }, fingerprint: 'abc123', warnings: [], message: 'Generated' };
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResult)
      });

      const input = { sourceArtifactId: 'artifact-123', reviewedFindingIds: ['F-0001'], generationOptions: { deterministic: true } };
      const result = await api.generateBlueprint(mockToken, 'proj-123', input);

      expect(global.fetch).toHaveBeenCalledWith('/api/v1/projects/proj-123/blueprints/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockToken}`
        },
        body: JSON.stringify(input)
      });
      expect(result.blueprintId).toBe('BP-0001');
    });

    it('downloadBlueprintExport: returns Blob', async () => {
      const mockBlob = new Blob(['zip content'], { type: 'application/zip' });
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        blob: () => Promise.resolve(mockBlob)
      });

      const result = await api.downloadBlueprintExport(mockToken, 'proj-123', 'BP-0001', 'exp-123');

      expect(global.fetch).toHaveBeenCalledWith('/api/v1/projects/proj-123/blueprints/BP-0001/exports/exp-123/download', {
        headers: { Authorization: `Bearer ${mockToken}` }
      });
      expect(result).toBeInstanceOf(Blob);
    });

    it('deleteBlueprint: sends DELETE request with optional revision query', async () => {
      global.fetch = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ success: true }) });

      await api.deleteBlueprint(mockToken, 'proj-123', 'BP-0001');
      expect(global.fetch).toHaveBeenCalledWith('/api/v1/projects/proj-123/blueprints/BP-0001', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${mockToken}` }
      });

      await api.deleteBlueprint(mockToken, 'proj-123', 'BP-0001', 2);
      expect(global.fetch).toHaveBeenCalledWith('/api/v1/projects/proj-123/blueprints/BP-0001?revision=2', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${mockToken}` }
      });
    });
  });

  describe('Progress Tracker', () => {
    it('updateTaskStatus: sends correct payload', async () => {
      const mockTracker = {
        projectId: 'proj-123',
        blueprintId: 'BP-0001',
        blueprintRevision: 1,
        tasks: [{ taskId: 'T-0001', status: 'in_progress' }],
        totalTasks: 1,
        completedTasks: 0,
        inProgressTasks: 1,
        blockedTasks: 0,
        notStartedTasks: 0,
        inReviewTasks: 0,
        progressPercent: 0,
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:00.000Z'
      };
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ tracker: mockTracker })
      });

      const result = await api.updateTaskStatus(mockToken, 'proj-123', 'BP-0001', 'T-0001', { status: 'in_progress', notes: 'Starting work' });

      expect(global.fetch).toHaveBeenCalledWith('/api/v1/projects/proj-123/progress/trackers/BP-0001/tasks/T-0001/status', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockToken}`
        },
        body: JSON.stringify({ status: 'in_progress', notes: 'Starting work' })
      });
      expect(result.tracker.tasks[0].status).toBe('in_progress');
    });
  });

  describe('Error Handling', () => {
    it('throws on 4xx response with default error message', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: () => Promise.resolve({ message: 'Not found' })
      });

      await expect(api.getProject(mockToken, 'invalid')).rejects.toThrow('Failed to fetch project');
    });

    it('throws on 5xx response with default error message', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: () => Promise.resolve({ message: 'Internal server error' })
      });

      await expect(api.listProjects(mockToken)).rejects.toThrow('Failed to fetch projects');
    });

    it('throws on network error', async () => {
      global.fetch = vi.fn().mockRejectedValue(new TypeError('Network error'));

      await expect(api.listProjects(mockToken)).rejects.toThrow('Network error');
    });

    it('handles missing error message in response', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: () => Promise.resolve({})
      });

      await expect(api.register('test@test.com', 'pwd')).rejects.toThrow('Registration failed');
    });
  });

  describe('Token Attachment', () => {
    it('attaches Authorization header to all authenticated requests', async () => {
      global.fetch = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) });

      await api.listProjects(mockToken);
      const listCall = vi.mocked(global.fetch).mock.calls.at(-1)!;
      expect(listCall[1]).toEqual(expect.objectContaining({
        headers: expect.objectContaining({ Authorization: `Bearer ${mockToken}` })
      }));

      await api.getProject(mockToken, 'proj-123');
      const getCall = vi.mocked(global.fetch).mock.calls.at(-1)!;
      expect(getCall[1]).toEqual(expect.objectContaining({
        headers: expect.objectContaining({ Authorization: `Bearer ${mockToken}` })
      }));

      await api.createProject(mockToken, { name: 'Test', description: '', intendedUse: 'study', targetStack: { frontend: 'React', backend: 'NestJS', database: 'MongoDB' } });
      const createCall = vi.mocked(global.fetch).mock.calls.at(-1)!;
      expect(createCall[1]).toEqual(expect.objectContaining({
        headers: expect.objectContaining({ Authorization: `Bearer ${mockToken}` })
      }));
    });

    it('does not attach token to public endpoints', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ engine: 'REA', engineVersion: '6.9.0', ready: true, supportedFormats: [], systemStatus: {} })
      });

      await api.getCapabilities();

      const capsCall = vi.mocked(global.fetch).mock.calls.at(-1)!;
      expect(capsCall[0]).toBe('/api/v1/capabilities');
      // Check that Authorization header is NOT present
      const headers = capsCall[1]?.headers as Record<string, string> | undefined;
      expect(headers?.Authorization).toBeUndefined();
    });
  });

  describe('Download Response Handling', () => {
    it('downloadBlueprintExport: returns Blob for binary download', async () => {
      const mockBlob = new Blob(['PK\x03\x04'], { type: 'application/zip' });
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        blob: () => Promise.resolve(mockBlob)
      });

      const result = await api.downloadBlueprintExport(mockToken, 'proj-123', 'BP-0001', 'exp-123');

      expect(result).toBeInstanceOf(Blob);
      expect(result.type).toBe('application/zip');
    });

    it('downloadBlueprintExport: throws on error', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404
      });

      await expect(api.downloadBlueprintExport(mockToken, 'proj-123', 'BP-0001', 'exp-123')).rejects.toThrow('Failed to download export');
    });
  });

  describe('Typed Contract Adherence', () => {
    it('register: response matches User + token interface', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ user: mockUser, token: mockToken })
      });

      const result = await api.register('test@reforge.test', 'password123');

      expect(result).toHaveProperty('user');
      expect(result.user).toHaveProperty('id');
      expect(result.user).toHaveProperty('email');
      expect(result.user).toHaveProperty('role');
      expect(result).toHaveProperty('token');
      expect(typeof result.token).toBe('string');
    });

    it('listProjects: response matches Project[] interface', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ projects: [mockProject] })
      });

      const result = await api.listProjects(mockToken);

      expect(result).toHaveProperty('projects');
      expect(Array.isArray(result.projects)).toBe(true);
      expect(result.projects[0]).toHaveProperty('_id');
      expect(result.projects[0]).toHaveProperty('name');
      expect(result.projects[0]).toHaveProperty('slug');
      expect(result.projects[0]).toHaveProperty('targetStack');
    });

    it('getCapabilities: response matches Capabilities interface', async () => {
      const mockCaps = { engine: 'REA', engineVersion: '6.9.0', ready: true, supportedFormats: [], systemStatus: { dockerAvailable: true, isolationMode: 'process', maxFileSizeMb: 500, externalLlmEnabled: false, redisConnected: true } };
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockCaps)
      });

      const result = await api.getCapabilities();

      expect(result).toHaveProperty('engine');
      expect(result).toHaveProperty('engineVersion');
      expect(result).toHaveProperty('ready');
      expect(result).toHaveProperty('supportedFormats');
      expect(result).toHaveProperty('systemStatus');
    });
  });
});