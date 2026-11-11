import { Injectable, NotFoundException, BadRequestException, ConflictException, Inject } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ProgressTrackerModel, ProgressTrackerDocument, ProgressTask, TaskStatus, TaskStatusHistoryEntry } from './schemas/progress-tracker.schema.js';
import { BlueprintModel, BlueprintDocument } from './schemas/blueprint.schema.js';
import { ProjectsService } from '../projects/projects.service.js';
import { BlueprintService } from './blueprint.service.js';
import { Blueprint, DevelopmentTask } from '@reforge/contracts';

export interface UpdateTaskStatusDto {
  taskId: string;
  status: TaskStatus;
  notes?: string;
  evidence?: {
    summary: string;
    testResults?: string;
    verificationNotes?: string;
    evidenceRefs?: string[];
  };
}

export interface GenerateTrackerDto {
  blueprintId: string;
}

@Injectable()
export class ProgressTrackerService {
  constructor(
    @InjectModel(ProgressTrackerModel.name)
    private readonly trackerModel: Model<ProgressTrackerDocument>,
    @InjectModel(BlueprintModel.name)
    private readonly blueprintModel: Model<BlueprintDocument>,
    @Inject(ProjectsService)
    private readonly projectsService: ProjectsService,
    @Inject(BlueprintService)
    private readonly blueprintService: BlueprintService
  ) {}

  async generateTracker(
    ownerId: string,
    projectId: string,
    dto: GenerateTrackerDto
  ): Promise<ProgressTrackerDocument> {
    // Verify project ownership
    await this.projectsService.findById(ownerId, projectId);

    // Get the blueprint
    const blueprintDoc = await this.blueprintService.getBlueprint(ownerId, projectId, dto.blueprintId);

    // Check if tracker already exists for this blueprint revision (idempotent)
    const existingTracker = await this.trackerModel
      .findOne({ projectId, blueprintId: blueprintDoc.blueprintId, blueprintRevision: blueprintDoc.revision })
      .exec();

    if (existingTracker) {
      return existingTracker;
    }

    // Find the latest tracker from an earlier revision to preserve progress
    const previousTracker = await this.trackerModel
      .findOne({ 
        projectId, 
        blueprintId: blueprintDoc.blueprintId, 
        blueprintRevision: { $lt: blueprintDoc.revision }
      })
      .sort({ blueprintRevision: -1 })
      .exec();

    // Convert blueprint document to Blueprint type
    const blueprint = this.blueprintDocToBlueprint(blueprintDoc);

    // Create tasks from blueprint, preserving progress from previous tracker if available
    const tasks = this.createTasksFromBlueprint(blueprint, previousTracker);

    // Calculate initial counts
    const totalTasks = tasks.length;
    const completedTasks = tasks.filter(t => t.status === 'done').length;
    const inProgressTasks = tasks.filter(t => t.status === 'in_progress').length;
    const blockedTasks = tasks.filter(t => t.status === 'blocked').length;
    const notStartedTasks = tasks.filter(t => t.status === 'not_started').length;
    const inReviewTasks = tasks.filter(t => t.status === 'in_review').length;

    const trackerDoc = new this.trackerModel({
      projectId,
      blueprintId: blueprintDoc.blueprintId,
      blueprintRevision: blueprintDoc.revision,
      tasks,
      totalTasks,
      completedTasks,
      inProgressTasks,
      blockedTasks,
      notStartedTasks,
      inReviewTasks,
      lastUpdatedBy: ownerId
    });

    return trackerDoc.save();
  }

  private createTasksFromBlueprint(blueprint: Blueprint, previousTracker?: ProgressTrackerDocument | null): ProgressTask[] {
    const tasks: ProgressTask[] = [];
    const previousTasksMap = new Map<string, ProgressTask>();
    
    if (previousTracker) {
      for (const t of previousTracker.tasks) {
        previousTasksMap.set(t.taskId, t);
      }
    }

    for (const bpTask of blueprint.tasks) {
      const previousTask = previousTasksMap.get(bpTask.taskId);
      const now = new Date();

      let status = bpTask.status as TaskStatus;
      let statusHistory: TaskStatusHistoryEntry[] = [
        {
          status,
          changedAt: now,
          changedBy: 'system',
          notes: 'Initial state from blueprint generation'
        }
      ];
      let startedAt: Date | undefined;
      let completedAt: Date | undefined;

      // Preserve progress from previous tracker if task exists and is stable
      if (previousTask) {
        // Only preserve status if it's a terminal or meaningful state
        // Don't preserve 'not_started' or 'blocked' from old revisions
        if (['done', 'in_review', 'in_progress'].includes(previousTask.status)) {
          status = previousTask.status;
          statusHistory = previousTask.statusHistory;
          startedAt = previousTask.startedAt;
          completedAt = previousTask.completedAt;
        }
      }

      const task: ProgressTask = {
        taskId: bpTask.taskId,
        phaseId: bpTask.phaseId,
        title: bpTask.title,
        description: bpTask.description,
        requirementIds: bpTask.requirementIds,
        dependsOn: bpTask.dependsOn,
        acceptanceCriteria: bpTask.acceptanceCriteria,
        status,
        executionOrder: bpTask.executionOrder,
        statusHistory,
        evidenceRefs: bpTask.requirementIds,
        startedAt,
        completedAt
      };

      tasks.push(task);
    }

    return tasks;
  }

  async getTracker(ownerId: string, projectId: string, blueprintId: string): Promise<ProgressTrackerDocument> {
    await this.projectsService.findById(ownerId, projectId);

    const blueprintDoc = await this.blueprintService.getBlueprint(ownerId, projectId, blueprintId);

    const tracker = await this.trackerModel
      .findOne({ projectId, blueprintId: blueprintDoc.blueprintId, blueprintRevision: blueprintDoc.revision })
      .exec();

    if (!tracker) {
      // Generate if not exists
      return this.generateTracker(ownerId, projectId, { blueprintId: blueprintDoc.blueprintId });
    }

    return tracker;
  }

  async getTrackerByRevision(ownerId: string, projectId: string, revision: number): Promise<ProgressTrackerDocument> {
    await this.projectsService.findById(ownerId, projectId);

    const tracker = await this.trackerModel
      .findOne({ projectId, blueprintRevision: revision })
      .exec();

    if (!tracker) {
      throw new NotFoundException(`Progress tracker for revision ${revision} not found`);
    }

    return tracker;
  }

  async listTrackers(ownerId: string, projectId: string): Promise<ProgressTrackerDocument[]> {
    await this.projectsService.findById(ownerId, projectId);

    return this.trackerModel
      .find({ projectId })
      .sort({ blueprintRevision: -1 })
      .exec();
  }

  async updateTaskStatus(
    ownerId: string,
    projectId: string,
    blueprintId: string,
    dto: UpdateTaskStatusDto
  ): Promise<ProgressTrackerDocument> {
    // Use optimistic concurrency control with findOneAndUpdate
    const maxRetries = 3;
    let lastError: Error | null = null;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      // Get the current tracker
      const tracker = await this.getTracker(ownerId, projectId, blueprintId);

      const taskIndex = tracker.tasks.findIndex(t => t.taskId === dto.taskId);
      if (taskIndex === -1) {
        throw new NotFoundException(`Task ${dto.taskId} not found in tracker`);
      }

      const task = tracker.tasks[taskIndex];
      const oldStatus = task.status;
      const newStatus = dto.status;

      // Validate status transition
      if (!this.isValidTransition(oldStatus, newStatus)) {
        throw new BadRequestException(`Invalid status transition from ${oldStatus} to ${newStatus}`);
      }

      // Check dependencies for 'in_progress' and 'done' transitions
      if (newStatus === 'in_progress' || newStatus === 'done') {
        const dependencyCheck = this.checkDependencies(task, tracker.tasks, newStatus);
        if (!dependencyCheck.valid) {
          throw new BadRequestException(dependencyCheck.message);
        }
      }

      // Check completion evidence for 'done' transition
      if (newStatus === 'done' && !this.hasCompletionEvidence(task, dto)) {
        throw new BadRequestException(
          `Task ${task.taskId} cannot be marked done without completion evidence. ` +
          `Provide evidence such as: a meaningful summary of work completed, test results, ` +
          `verification notes, or references to supporting evidence.`
        );
      }

      // Update task
      const now = new Date();
      const historyEntry: TaskStatusHistoryEntry = {
        status: newStatus,
        changedAt: now,
        changedBy: ownerId,
        notes: dto.notes
      };

      const updatedTasks = [...tracker.tasks];
      updatedTasks[taskIndex] = {
        ...task,
        status: newStatus,
        statusHistory: [...task.statusHistory, historyEntry],
        startedAt: task.startedAt || (newStatus === 'in_progress' || newStatus === 'in_review' ? now : task.startedAt),
        completedAt: newStatus === 'done' ? now : task.completedAt
      };

      // Recalculate counts
      const totalTasks = updatedTasks.length;
      const completedTasks = updatedTasks.filter(t => t.status === 'done').length;
      const inProgressTasks = updatedTasks.filter(t => t.status === 'in_progress').length;
      const blockedTasks = updatedTasks.filter(t => t.status === 'blocked').length;
      const notStartedTasks = updatedTasks.filter(t => t.status === 'not_started').length;
      const inReviewTasks = updatedTasks.filter(t => t.status === 'in_review').length;

      // Use findOneAndUpdate with version check for optimistic concurrency
      const updatedTracker = await this.trackerModel.findOneAndUpdate(
        { 
          projectId, 
          blueprintId: tracker.blueprintId, 
          blueprintRevision: tracker.blueprintRevision,
          version: tracker.version  // Optimistic concurrency check
        },
        {
          $set: {
            tasks: updatedTasks,
            totalTasks,
            completedTasks,
            inProgressTasks,
            blockedTasks,
            notStartedTasks,
            inReviewTasks,
            lastUpdatedBy: ownerId
          },
          $inc: { version: 1 }
        },
        { new: true, runValidators: true }
      ).exec();

      if (!updatedTracker) {
        // Version conflict - another process modified the tracker
        lastError = new ConflictException('Tracker was modified by another process. Please retry.');
        continue;
      }

      return updatedTracker;
    }

    throw lastError || new ConflictException('Failed to update task status after retries due to concurrent modifications');
  }

  private isValidTransition(from: TaskStatus, to: TaskStatus): boolean {
    const validTransitions: Record<TaskStatus, TaskStatus[]> = {
      not_started: ['in_progress', 'blocked'],
      in_progress: ['in_review', 'blocked', 'not_started'],
      in_review: ['done', 'in_progress', 'blocked'],
      blocked: ['not_started', 'in_progress'],
      done: ['in_review'] // Allow reopening
    };

    return validTransitions[from]?.includes(to) ?? false;
  }

  private checkDependencies(task: ProgressTask, allTasks: ProgressTask[], targetStatus: TaskStatus): { valid: boolean; message?: string } {
    for (const depId of task.dependsOn) {
      const depTask = allTasks.find(t => t.taskId === depId);
      if (!depTask) {
        return { valid: false, message: `Dependency ${depId} not found` };
      }
      if (depTask.status !== 'done') {
        return { 
          valid: false, 
          message: `Cannot transition ${task.taskId} to ${targetStatus}: dependency ${depId} is not done (status: ${depTask.status})` 
        };
      }
    }
    return { valid: true };
  }

  private hasCompletionEvidence(task: ProgressTask, dto?: UpdateTaskStatusDto): boolean {
    // A task is considered to have completion evidence if:
    // - It has meaningful completion evidence from the transition DTO
    // - Evidence summary is non-empty and not just whitespace
    // - Test results or verification notes are provided
    // - Evidence references are provided
    // 
    // Acceptance criteria alone are NOT completion evidence
    
    if (!dto?.evidence) {
      return false;
    }

    const { summary, testResults, verificationNotes, evidenceRefs } = dto.evidence;

    // Check if summary is meaningful (non-empty, not just whitespace, not a placeholder)
    const hasValidSummary = !!summary && summary.trim().length > 0 && 
      !/^(done|completed|finished|ok|yes|yep|✓|✅)$/i.test(summary.trim());

    // Check if test results are provided
    const hasTestResults = !!testResults && testResults.trim().length > 0;

    // Check if verification notes are provided
    const hasVerificationNotes = !!verificationNotes && verificationNotes.trim().length > 0;

    // Check if evidence references are provided
    const hasEvidenceRefs = !!evidenceRefs && evidenceRefs.length > 0;

    // Require at least one form of meaningful evidence
    return hasValidSummary || hasTestResults || hasVerificationNotes || hasEvidenceRefs;
  }

  private blueprintDocToBlueprint(blueprintDoc: BlueprintDocument): Blueprint {
    return {
      schemaVersion: blueprintDoc.schemaVersion,
      blueprintId: blueprintDoc.blueprintId,
      project: blueprintDoc.projectMeta,
      source: blueprintDoc.source,
      findings: blueprintDoc.findings,
      evidence: blueprintDoc.evidence,
      features: blueprintDoc.features,
      requirements: blueprintDoc.requirements,
      screenSpecs: blueprintDoc.screenSpecs,
      userWorkflows: blueprintDoc.userWorkflows,
      architecture: blueprintDoc.architecture,
      databaseDesign: blueprintDoc.databaseDesign,
      apiContracts: blueprintDoc.apiContracts,
      businessRules: blueprintDoc.businessRules,
      phases: blueprintDoc.phases,
      tasks: blueprintDoc.tasks,
      testSpecifications: blueprintDoc.testSpecifications,
      decisions: blueprintDoc.decisions,
      blockers: blueprintDoc.blockers,
      unknowns: blueprintDoc.unknowns,
      gaps: blueprintDoc.gaps,
      resolvedGaps: (blueprintDoc as any).resolvedGaps || [],
      aiEnrichment: (blueprintDoc as any).aiEnrichment,
      quality: blueprintDoc.quality,
      generation: blueprintDoc.generation
    } as any;
  }
}