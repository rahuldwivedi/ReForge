import { useState } from 'react';
import { api, type AnalysisJob, type SourceArtifact } from '../services/api.ts';
import { ConfirmationModal } from './ConfirmationModal.tsx';

interface JobProgressDashboardProps {
  token: string;
  projectId: string;
  artifacts: SourceArtifact[];
  jobs?: AnalysisJob[];
  onRefreshJobs?: () => void;
  onRefreshArtifacts: () => void;
}

export function JobProgressDashboard({
  token,
  projectId,
  artifacts,
  jobs = [],
  onRefreshJobs,
  onRefreshArtifacts
}: JobProgressDashboardProps) {
  const [submittingForArtifact, setSubmittingForArtifact] = useState<string | null>(null);
  const [artifactToDelete, setArtifactToDelete] = useState<string | null>(null);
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

  function handleDeleteArtifact(artifactId: string) {
    setArtifactToDelete(artifactId);
  }

  async function confirmDeleteArtifact() {
    if (!artifactToDelete) return;
    const artifactId = artifactToDelete;
    setArtifactToDelete(null);
    try {
      await api.deleteArtifact(token, projectId, artifactId);
      onRefreshArtifacts();
      if (onRefreshJobs) {
        onRefreshJobs();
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

      {/* Uploaded Artifacts List */}
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <h3 style={{ fontSize: '1.125rem', fontWeight: 600, marginBottom: '0.75rem' }}>
          Uploaded Application Artifacts ({artifacts.length})
        </h3>
        {artifacts.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            No artifacts uploaded yet. Click <strong>Submit Artifact</strong> above to begin investigation.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {artifacts.map((art) => {
              const activeJob = jobs.find(
                (j) => j.sourceArtifactId === art._id && (j.status === 'running' || j.status === 'queued')
              );
              const latestCompletedJob = jobs.find(
                (j) => j.sourceArtifactId === art._id && j.status === 'completed'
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
                      <span style={{ fontWeight: 600, fontSize: '0.9375rem' }}>
                        📦 {art.originalFilename}
                      </span>
                      {activeJob && (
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
                          🔄 {activeJob.status === 'queued' ? 'Queued' : `Analyzing ${activeJob.progressPercent}%`}
                        </span>
                      )}
                      {!activeJob && latestCompletedJob && (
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
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                      Format: <strong>{art.detectedFormat}</strong> • Size: {(art.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                      {art.entryCount > 1 ? ` • ${art.entryCount} entries` : ''} • SHA-256: <code>{art.sha256.slice(0, 12)}...</code>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    <button
                      className="btn btn-secondary"
                      style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem' }}
                      onClick={() => handleStartJob(art._id)}
                      disabled={submittingForArtifact === art._id || !!activeJob}
                    >
                      {submittingForArtifact === art._id
                        ? 'Queueing...'
                        : activeJob
                        ? 'Analyzing...'
                        : '🚀 Analyze'}
                    </button>
                    <button
                      className="btn btn-danger"
                      style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem' }}
                      onClick={() => handleDeleteArtifact(art._id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmationModal
        isOpen={!!artifactToDelete}
        title="Delete Artifact"
        message="Are you sure you want to delete this artifact? This will remove the uploaded file from the project."
        confirmLabel="Delete Artifact"
        onConfirm={confirmDeleteArtifact}
        onCancel={() => setArtifactToDelete(null)}
      />
    </div>
  );
}
