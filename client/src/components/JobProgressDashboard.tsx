import { useState } from 'react';
import { api, type AnalysisJob, type SourceArtifact } from '../services/api.ts';
import { ConfirmationModal } from './ConfirmationModal.tsx';
import { FormatIcon } from './FormatIcon.tsx';

interface JobProgressDashboardProps {
  token: string;
  projectId: string;
  artifacts: SourceArtifact[];
  jobs?: AnalysisJob[];
  onRefreshJobs?: () => void;
  onRefreshArtifacts: () => void;
  onArtifactDeleted?: () => void;
}

export function JobProgressDashboard({
  token,
  projectId,
  artifacts,
  jobs = [],
  onRefreshJobs,
  onRefreshArtifacts,
  onArtifactDeleted
}: JobProgressDashboardProps) {
  const [submittingForArtifact, setSubmittingForArtifact] = useState<string | null>(null);
  const [artifactToDelete, setArtifactToDelete] = useState<SourceArtifact | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleStartJob(artifactId: string) {
    try {
      setSubmittingForArtifact(artifactId);
      setError(null);
      await api.createJob(token, projectId, {
        sourceArtifactId: artifactId,
        kind: 'analysis.run',
        idempotencyKey: `run-${artifactId}-${Date.now()}`
      });
      if (onRefreshJobs) {
        onRefreshJobs();
      }
    } catch (err: any) {
      setError(err.message || 'Failed to submit analysis job');
    } finally {
      setSubmittingForArtifact(null);
    }
  }

  function handleDeleteArtifact(art: SourceArtifact) {
    setArtifactToDelete(art);
  }

  async function confirmDeleteArtifact() {
    if (!artifactToDelete) return;
    const toDelete = artifactToDelete;
    setArtifactToDelete(null);
    try {
      await api.deleteArtifact(token, projectId, toDelete._id);
      onRefreshArtifacts();
      if (onRefreshJobs) {
        onRefreshJobs();
      }
      if (onArtifactDeleted) {
        onArtifactDeleted();
      }
    } catch (err: any) {
      setError(err.message || 'Failed to delete artifact');
    }
  }

  return (
    <div style={{ marginTop: '2rem' }}>
      {error && (
        <div style={{
          backgroundColor: 'rgba(239, 68, 68, 0.1)',
          border: '1px solid var(--danger)',
          borderRadius: '6px',
          padding: '0.75rem',
          color: '#fca5a5',
          fontSize: '0.875rem',
          marginBottom: '1rem'
        }}>
          {error}
        </div>
      )}

      {/* Uploaded Artifacts List - Only display if artifacts have been uploaded */}
      {artifacts.length > 0 && (
        <div className="card" style={{ marginBottom: '1.5rem' }}>
          <h3 style={{ fontSize: '1.125rem', fontWeight: 600, marginBottom: '0.75rem' }}>
            Uploaded Application Artifacts ({artifacts.length})
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {artifacts.map((art) => {
              const activeAnalysisJob = jobs.find(
                (j) => j.sourceArtifactId === art._id && j.kind === 'analysis.run' && (j.status === 'running' || j.status === 'queued')
              );
              const activeBlueprintJob = jobs.find(
                (j) => j.sourceArtifactId === art._id && j.kind === 'blueprint.generate' && (j.status === 'running' || j.status === 'queued')
              );
              const latestCompletedAnalysisJob = jobs.find(
                (j) => j.sourceArtifactId === art._id && j.kind === 'analysis.run' && j.status === 'completed'
              );

              return (
                <div
                  key={art._id}
                  style={{
                    backgroundColor: 'rgba(15, 23, 42, 0.4)',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    padding: '0.875rem 1rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '1rem'
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <FormatIcon format={art.detectedFormat} size={16} />
                      <span style={{ fontWeight: 600, fontSize: '0.9375rem' }}>
                        {art.originalFilename}
                      </span>
                      {activeAnalysisJob && (
                        <span
                          style={{
                            backgroundColor: 'rgba(59, 130, 246, 0.15)',
                            color: '#60a5fa',
                            fontSize: '0.7rem',
                            padding: '2px 6px',
                            borderRadius: '4px',
                            fontWeight: 600,
                          }}
                        >
                          🔄 {activeAnalysisJob.status === 'queued' ? 'Analysis Queued' : `Analyzing ${activeAnalysisJob.progressPercent}%`}
                        </span>
                      )}
                      {activeBlueprintJob && !activeAnalysisJob && (
                        <span
                          style={{
                            backgroundColor: 'rgba(168, 85, 247, 0.15)',
                            color: '#c084fc',
                            border: '1px solid rgba(168, 85, 247, 0.3)',
                            fontSize: '0.7rem',
                            padding: '2px 6px',
                            borderRadius: '4px',
                            fontWeight: 600,
                          }}
                        >
                          ⚡ {activeBlueprintJob.status === 'queued' ? 'Blueprint Queued' : `Generating Blueprint ${activeBlueprintJob.progressPercent}%`}
                        </span>
                      )}
                      {!activeAnalysisJob && !activeBlueprintJob && latestCompletedAnalysisJob && (
                        <span
                          style={{
                            backgroundColor: 'rgba(16, 185, 129, 0.15)',
                            color: '#34d399',
                            fontSize: '0.7rem',
                            padding: '2px 6px',
                            borderRadius: '4px',
                            fontWeight: 600,
                          }}
                        >
                          ✓ Analyzed
                        </span>
                      )}
                      {art.storageState === 'purged' && (
                        <span
                          title="Source binary has been permanently purged from server storage following successful AST extraction. Re-upload file to re-run analysis."
                          style={{
                            backgroundColor: 'rgba(16, 185, 129, 0.12)',
                            color: '#34d399',
                            border: '1px solid rgba(16, 185, 129, 0.3)',
                            fontSize: '0.7rem',
                            padding: '2px 8px',
                            borderRadius: '4px',
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                            cursor: 'help'
                          }}
                        >
                          🔒 Zero-Retention (Purged)
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                      Format: <strong>{art.detectedFormat}</strong> • Size: {(art.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                      {art.entryCount > 1 ? ` • ${art.entryCount} entries` : ''} • SHA-256: <code>{art.sha256.slice(0, 12)}...</code>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    <button
                      className="btn btn-secondary"
                      style={{
                        fontSize: '0.75rem',
                        padding: '0.35rem 0.65rem',
                        opacity: art.storageState === 'purged' ? 0.6 : 1,
                        cursor: art.storageState === 'purged' ? 'not-allowed' : 'pointer'
                      }}
                      onClick={() => handleStartJob(art._id)}
                      disabled={submittingForArtifact === art._id || !!activeAnalysisJob || art.storageState === 'purged'}
                      title={art.storageState === 'purged' ? 'Source binary has been purged under zero-retention policy. Re-upload file to re-run analysis.' : undefined}
                    >
                      {submittingForArtifact === art._id
                        ? 'Queueing...'
                        : activeAnalysisJob
                        ? 'Analyzing...'
                        : art.storageState === 'purged'
                        ? '🔒 Binary Purged'
                        : '🚀 Analyze'}
                    </button>
                    <button
                      className="btn btn-danger"
                      style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem' }}
                      onClick={() => handleDeleteArtifact(art)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={!!artifactToDelete}
        title="Delete Artifact & Findings"
        message={
          artifactToDelete
            ? `Deleting "${artifactToDelete.originalFilename}" will permanently remove the uploaded artifact and cascade delete all its associated investigation findings and evidence records from this project. This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Artifact & Findings"
        requireConfirmationText={artifactToDelete ? `Delete ${artifactToDelete.originalFilename}` : undefined}
        onConfirm={confirmDeleteArtifact}
        onCancel={() => setArtifactToDelete(null)}
      />
    </div>
  );
}
