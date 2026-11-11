import { JobStatus, ArtifactStatus } from '@reforge/contracts';
export * from '@reforge/contracts';

/**
 * Domain rules and state transition guards
 */
export const PROJECT_STATUSES = ['active', 'archived', 'tombstoned'] as const;
export type ProjectStatus = typeof PROJECT_STATUSES[number];

export function canTransitionProject(current: ProjectStatus, next: ProjectStatus): boolean {
  if (current === next) return true;
  if (current === 'tombstoned') return false; // Tombstoned cannot transition to a different status
  if (current === 'active' && (next === 'archived' || next === 'tombstoned')) return true;
  if (current === 'archived' && (next === 'active' || next === 'tombstoned')) return true;
  return false;
}

export function canTransitionJob(current: JobStatus, next: JobStatus): boolean {
  if (current === next) return true;
  switch (current) {
    case 'queued':
      return next === 'running' || next === 'canceled';
    case 'running':
      return next === 'completed' || next === 'partial' || next === 'failed' || next === 'canceled' || next === 'queued';
    case 'failed':
      return next === 'queued' || next === 'running'; // Retry
    case 'completed':
    case 'partial':
    case 'canceled':
      return false; // Terminal states
    default:
      return false;
  }
}

export function canTransitionArtifact(current: ArtifactStatus, next: ArtifactStatus): boolean {
  if (current === next) return true;
  switch (current) {
    case 'uploaded':
      return next === 'validated' || next === 'rejected' || next === 'deleted';
    case 'validated':
      return next === 'deleted';
    case 'rejected':
      return next === 'deleted';
    case 'deleted':
      return false;
    default:
      return false;
  }
}
