import { z } from 'zod';
import { FindingSchema } from './finding.js';
import { RequirementSchema } from './requirement.js';
import { DevelopmentTaskSchema } from './task.js';

export const PhaseSchema = z.object({
  id: z.string().regex(/^P\d+$/, 'Phase id must match P0-P9 format'),
  name: z.string().min(1),
  description: z.string().default(''),
  dependsOn: z.array(z.string()).default([]),
  exitCriteria: z.array(z.string()).default([])
});
export type Phase = z.infer<typeof PhaseSchema>;

export const GapSchema = z.object({
  id: z.string().regex(/^G-\d+$/, 'Gap id must match G-XXXX format'),
  description: z.string().min(1),
  severity: z.enum(['low', 'medium', 'high', 'critical'])
});
export type Gap = z.infer<typeof GapSchema>;

export const QualityReportSchema = z.object({
  status: z.enum(['draft', 'pass', 'pass_with_warnings', 'fail']),
  errors: z.array(z.string()).default([]),
  warnings: z.array(z.string()).default([])
});
export type QualityReport = z.infer<typeof QualityReportSchema>;

export const BlueprintSchema = z.object({
  schemaVersion: z.string().regex(/^\d+\.\d+\.\d+$/, 'schemaVersion must follow semver'),
  project: z.object({
    name: z.string().min(1).max(120),
    description: z.string().default(''),
    targetStack: z.record(z.any()).default({}),
    intendedUse: z.string().min(1)
  }),
  source: z.object({
    kind: z.string().min(1),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    analysisStatus: z.string().min(1),
    reaVersion: z.string().nullable().default(null)
  }),
  findings: z.array(FindingSchema).default([]),
  requirements: z.array(RequirementSchema).default([]),
  phases: z.array(PhaseSchema).default([]),
  tasks: z.array(DevelopmentTaskSchema).default([]),
  gaps: z.array(GapSchema).default([]),
  quality: QualityReportSchema.default({ status: 'draft', errors: [], warnings: [] })
}).superRefine((data, ctx) => {
  // 1. Verify Task dependencies are acyclic
  const taskMap = new Map<string, string[]>();
  for (const t of data.tasks) {
    taskMap.set(t.taskId, t.dependsOn);
  }

  const visited = new Set<string>();
  const recursionStack = new Set<string>();

  function hasCycle(taskId: string): boolean {
    visited.add(taskId);
    recursionStack.add(taskId);

    const deps = taskMap.get(taskId) || [];
    for (const dep of deps) {
      if (!visited.has(dep)) {
        if (hasCycle(dep)) return true;
      } else if (recursionStack.has(dep)) {
        return true;
      }
    }

    recursionStack.delete(taskId);
    return false;
  }

  for (const taskId of taskMap.keys()) {
    if (!visited.has(taskId)) {
      if (hasCycle(taskId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Cyclic task dependency detected involving task "${taskId}".`,
          path: ['tasks']
        });
        break;
      }
    }
  }

  // 2. Verify Task requirement references resolve
  const reqIds = new Set(data.requirements.map((r) => r.requirementId));
  for (let i = 0; i < data.tasks.length; i++) {
    const task = data.tasks[i];
    for (const reqId of task.requirementIds) {
      if (!reqIds.has(reqId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Task ${task.taskId} references unknown requirementId "${reqId}".`,
          path: ['tasks', i, 'requirementIds']
        });
      }
    }
  }

  // 3. Verify Task phase references resolve
  const phaseIds = new Set(data.phases.map((p) => p.id));
  for (let i = 0; i < data.tasks.length; i++) {
    const task = data.tasks[i];
    if (phaseIds.size > 0 && !phaseIds.has(task.phaseId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Task ${task.taskId} references unknown phaseId "${task.phaseId}".`,
        path: ['tasks', i, 'phaseId']
      });
    }
  }
});

export type Blueprint = z.infer<typeof BlueprintSchema>;
