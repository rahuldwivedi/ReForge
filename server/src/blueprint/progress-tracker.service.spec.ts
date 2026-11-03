import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ProgressTrackerService } from './progress-tracker.service.js';

const { mockTrackerModel, mockBlueprintModel } = vi.hoisted(() => ({
  mockTrackerModel: class {
    static findOne = vi.fn();
    static findOneAndUpdate = vi.fn();
    static find = vi.fn();
  },
  mockBlueprintModel: {
    findOne: vi.fn()
  }
}));

const mockProjectsService = {
  findById: vi.fn()
};

const mockBlueprintService = {
  getBlueprint: vi.fn()
};

describe('ProgressTrackerService', () => {
  let service: ProgressTrackerService;

  const ownerId = new Types.ObjectId().toString();
  const projectId = new Types.ObjectId().toString();
  const blueprintId = 'BP-0001';

  const mockBlueprintDoc = {
    _id: new Types.ObjectId(),
    blueprintId,
    revision: 1,
    projectMeta: { name: 'Test', description: '', targetStack: {}, intendedUse: 'study' },
    source: { kind: 'js', sha256: 'a'.repeat(64), analysisStatus: 'completed', reaVersion: '6.9.0' },
    findings: [],
    evidence: [],
    features: [],
    requirements: [],
    screenSpecs: [],
    userWorkflows: [],
    architecture: [],
    databaseDesign: [],
    apiContracts: [],
    businessRules: [],
    phases: [
      { id: 'P1', name: 'Foundation', description: '', dependsOn: [], exitCriteria: [] },
      { id: 'P2', name: 'Core', description: '', dependsOn: ['P1'], exitCriteria: [] }
    ],
    tasks: [
      { taskId: 'T-0001', phaseId: 'P1', title: 'Task 1', description: '', requirementIds: [], dependsOn: [], acceptanceCriteria: ['Done'], status: 'not_started', executionOrder: 1 },
      { taskId: 'T-0002', phaseId: 'P1', title: 'Task 2', description: '', requirementIds: [], dependsOn: [], acceptanceCriteria: ['Done'], status: 'not_started', executionOrder: 2 },
      { taskId: 'T-0003', phaseId: 'P2', title: 'Task 3', description: '', requirementIds: [], dependsOn: ['T-0001'], acceptanceCriteria: ['Done'], status: 'not_started', executionOrder: 3 }
    ],
    testSpecifications: [],
    decisions: [],
    blockers: [],
    unknowns: [],
    gaps: [],
    quality: { status: 'pass', errors: [], warnings: [] },
    generation: { generatedAt: new Date().toISOString(), generatorVersion: '1.0.0', inputFingerprint: 'a'.repeat(64), reaVersion: '6.9.0', evidenceVersion: '1.0.0', findingVersion: '1.0.0', schemaVersion: '1.0.0', aiProvider: null, aiModel: null, deterministic: true, durationMs: 100 }
  };

  beforeEach(() => {
    vi.resetAllMocks();
    service = new ProgressTrackerService(mockTrackerModel as any, mockBlueprintModel as any, mockProjectsService as any, mockBlueprintService as any);
  });

  const query = (resolvedValue: any) => {
    const promise = Promise.resolve(resolvedValue);
    return {
      exec: vi.fn().mockResolvedValue(resolvedValue),
      then: promise.then.bind(promise),
      catch: promise.catch.bind(promise)
    } as any;
  };

  const mockTracker = {
    _id: new Types.ObjectId(),
    projectId,
    blueprintId,
    blueprintRevision: 1,
    version: 0,
    tasks: [
      { taskId: 'T-0001', phaseId: 'P1', title: 'Task 1', description: '', requirementIds: [], dependsOn: [], acceptanceCriteria: ['Done'], status: 'not_started', executionOrder: 1, statusHistory: [] },
      { taskId: 'T-0003', phaseId: 'P2', title: 'Task 3', description: '', requirementIds: [], dependsOn: ['T-0001'], acceptanceCriteria: ['Done'], status: 'not_started', executionOrder: 3, statusHistory: [] }
    ],
    totalTasks: 2,
    completedTasks: 0,
    inProgressTasks: 0,
    blockedTasks: 0,
    notStartedTasks: 2,
    inReviewTasks: 0,
    lastUpdatedBy: ownerId,
    save: vi.fn()
  };

  describe('isValidTransition', () => {
    it('allows not_started -> in_progress', () => {
      const svc = service as any;
      expect(svc.isValidTransition('not_started', 'in_progress')).toBe(true);
    });
    it('allows in_progress -> done via in_review', () => {
      const svc = service as any;
      expect(svc.isValidTransition('in_progress', 'in_review')).toBe(true);
      expect(svc.isValidTransition('in_review', 'done')).toBe(true);
    });
    it('blocks not_started -> done directly', () => {
      const svc = service as any;
      expect(svc.isValidTransition('not_started', 'done')).toBe(false);
    });
    it('blocks done -> not_started directly', () => {
      const svc = service as any;
      expect(svc.isValidTransition('done', 'not_started')).toBe(false);
    });
  });

  describe('checkDependencies', () => {
    it('passes when all dependencies are done', () => {
      const svc = service as any;
      const task = { taskId: 'T-0003', dependsOn: ['T-0001'] };
      const allTasks = [
        { taskId: 'T-0001', status: 'done' },
        { taskId: 'T-0002', status: 'not_started' }
      ];
      const result = svc.checkDependencies(task, allTasks, 'in_progress');
      expect(result.valid).toBe(true);
    });

    it('fails when a dependency is not done', () => {
      const svc = service as any;
      const task = { taskId: 'T-0003', dependsOn: ['T-0002'] };
      const allTasks = [
        { taskId: 'T-0001', status: 'done' },
        { taskId: 'T-0002', status: 'not_started' }
      ];
      const result = svc.checkDependencies(task, allTasks, 'in_progress');
      expect(result.valid).toBe(false);
      expect(result.message).toContain('not done');
    });

    it('fails when dependency does not exist', () => {
      const svc = service as any;
      const task = { taskId: 'T-0003', dependsOn: ['T-9999'] };
      const allTasks = [{ taskId: 'T-0001', status: 'done' }];
      const result = svc.checkDependencies(task, allTasks, 'in_progress');
      expect(result.valid).toBe(false);
      expect(result.message).toContain('not found');
    });
  });

  describe('hasCompletionEvidence', () => {
    it('returns false when no evidence DTO provided', () => {
      const svc = service as any;
      expect(svc.hasCompletionEvidence({} as any, undefined)).toBe(false);
    });

    it('returns true with meaningful summary', () => {
      const svc = service as any;
      expect(svc.hasCompletionEvidence({} as any, { evidence: { summary: 'Implemented the notes API endpoint with tests' } })).toBe(true);
    });

    it('returns false with placeholder summary', () => {
      const svc = service as any;
      expect(svc.hasCompletionEvidence({} as any, { evidence: { summary: 'done' } })).toBe(false);
      expect(svc.hasCompletionEvidence({} as any, { evidence: { summary: 'completed' } })).toBe(false);
      expect(svc.hasCompletionEvidence({} as any, { evidence: { summary: '✓' } })).toBe(false);
    });

    it('returns true with test results', () => {
      const svc = service as any;
      expect(svc.hasCompletionEvidence({} as any, { evidence: { testResults: 'All tests pass' } })).toBe(true);
    });

    it('returns true with verification notes', () => {
      const svc = service as any;
      expect(svc.hasCompletionEvidence({} as any, { evidence: { verificationNotes: 'Verified by QA' } })).toBe(true);
    });

    it('returns true with evidence refs', () => {
      const svc = service as any;
      expect(svc.hasCompletionEvidence({} as any, { evidence: { evidenceRefs: ['EV-0001'] } })).toBe(true);
    });
  });

  describe('updateTaskStatus', () => {
    beforeEach(() => {
      mockProjectsService.findById.mockResolvedValue({ _id: projectId, ownerId });
      mockBlueprintService.getBlueprint.mockResolvedValue(mockBlueprintDoc as any);
      mockTrackerModel.findOne.mockReturnValue(query(mockTracker));
    });

    it('transitions not_started -> in_progress without dependencies', async () => {
      mockTrackerModel.findOneAndUpdate.mockReturnValue(query({ ...mockTracker, version: 1 }));

      const result = await service.updateTaskStatus(ownerId, projectId, blueprintId, {
        taskId: 'T-0001',
        status: 'in_progress'
      });
      expect(result).toBeDefined();
    });

    it('blocks in_review -> done without completion evidence', async () => {
      const inReviewTracker = {
        ...mockTracker,
        tasks: [{ ...mockTracker.tasks[0], status: 'in_review' }],
        version: 1
      };
      mockTrackerModel.findOne.mockReturnValue(query(inReviewTracker));
      await expect(
        service.updateTaskStatus(ownerId, projectId, blueprintId, { taskId: 'T-0001', status: 'done' })
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws NotFoundException when task not found', async () => {
      await expect(
        service.updateTaskStatus(ownerId, projectId, blueprintId, { taskId: 'T-9999', status: 'in_progress' })
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('handles optimistic concurrency conflict (version mismatch)', async () => {
      mockTrackerModel.findOneAndUpdate.mockReturnValue(query(null));
      await expect(
        service.updateTaskStatus(ownerId, projectId, blueprintId, { taskId: 'T-0001', status: 'in_progress' })
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
