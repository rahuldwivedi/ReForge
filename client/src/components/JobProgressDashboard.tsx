import { useState, useEffect } from 'react';
import { api, type AnalysisJob, type SourceArtifact } from '../services/api.ts';

interface JobProgressDashboardProps {
  token: string;
  projectId: string;
  artifacts: SourceArtifact[];
  onRefreshArtifacts: () => void;
}

export function JobProgressDashboard({
  token,
  projectId,
  artifacts,
  onRefreshArtifacts
}: JobProgressDashboardProps) {
  const [jobs, setJobs] = useState<AnalysisJob[]>([]);
  const [submittingForArtifact, setSubmittingForArtifact] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadJobs();
    const interval = setInterval(loadJobs, 2500);
    return () => clearInterval(interval);
  }, [projectId]);

  async function loadJobs() {
    try {
      const res = await api.listJobs(token, projectId);
      setJobs(res.jobs);
    } catch (err: any) {
      console.warn('Could not poll jobs:', err.message);
    }
  }

  async function handleStartJob(artifactId: string) {
    try {
      setSubmittingForArtifact(artifactId);
      setError(null);
      await api.createJob(token, projectId, {
        sourceArtifactId: artifactId,
        kind: 'analysis.run',
        idempotencyKey: `run-${artifactId}-${Date.now()}`
      });
      await loadJobs();
    } catch (err: any) {
      setError(err.message || 'Failed to submit analysis job');
    } finally {
      setSubmittingForArtifact(null);
    }
  }

  async function handleCancelJob(jobId: string) {
    try {
      await api.cancelJob(token, projectId, jobId);
      await loadJobs();
    } catch (err: any) {
      setError(err.message || 'Failed to cancel job');
    }
  }

  async function handleDeleteArtifact(artifactId: string) {
    if (!confirm('Are you sure you want to delete this artifact?')) return;
    try {
      await api.deleteArtifact(token, projectId, artifactId);
      onRefreshArtifacts();
    } catch (err: any) {
      setError(err.message || 'Failed to delete artifact');
    }
  }

  function getStatusBadge(status: AnalysisJob['status']) {
    const styleMap: Record<string, { bg: string; color: string; label: string }> = {
      queued: { bg: 'rgba(234, 179, 8, 0.15)', color: '#facc15', label: 'Queued' },
      running: { bg: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', label: 'Running' },
      completed: { bg: 'rgba(16, 185, 129, 0.15)', color: '#34d399', label: 'Completed' },
      partial: { bg: 'rgba(249, 115, 22, 0.15)', color: '#fb923c', label: 'Partial' },
      failed: { bg: 'rgba(239, 68, 68, 0.15)', color: '#f87171', label: 'Failed' },
      canceled: { bg: 'rgba(100, 116, 139, 0.2)', color: '#94a3b8', label: 'Canceled' }
    };
    const s = styleMap[status] || { bg: 'rgba(100, 116, 139, 0.2)', color: '#94a3b8', label: status };

    return (
      <span style={{
        backgroundColor: s.bg,
        color: s.color,
        padding: '3px 8px',
        borderRadius: '4px',
        fontSize: '0.75rem',
        fontWeight: 600
      }}>
        {s.label}
      </span>
    );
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

      {/* Artifacts List */}
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <h3 style={{ fontSize: '1.125rem', fontWeight: 600, marginBottom: '0.75rem' }}>
          Uploaded Application Artifacts ({artifacts.length})
        </h3>
        {artifacts.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            No artifacts uploaded yet. Submit a package above to begin investigation.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {artifacts.map((art) => (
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
                  <div style={{ fontWeight: 600, fontSize: '0.9375rem' }}>
                    📦 {art.originalFilename}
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
                    disabled={submittingForArtifact === art._id}
                  >
                    {submittingForArtifact === art._id ? 'Queueing...' : '🚀 Analyze'}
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
            ))}
          </div>
        )}
      </div>

      {/* Jobs Progress List */}
      <div className="card">
        <h3 style={{ fontSize: '1.125rem', fontWeight: 600, marginBottom: '0.75rem' }}>
          Background Processing Jobs ({jobs.length})
        </h3>
        {jobs.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            No jobs submitted yet. Click "Analyze" on an uploaded artifact to trigger asynchronous preflight and capability evaluation.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {jobs.map((job) => (
              <div
                key={job.jobId}
                style={{
                  backgroundColor: 'rgba(15, 23, 42, 0.5)',
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                  padding: '1rem'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <span style={{ fontWeight: 600, fontSize: '0.875rem' }}>Job: {job.jobId}</span>
                    {getStatusBadge(job.status)}
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                      Stage: <strong>{job.stage}</strong>
                    </span>
                  </div>

                  {(job.status === 'queued' || job.status === 'running') && (
                    <button
                      className="btn btn-secondary"
                      style={{ fontSize: '0.7rem', padding: '2px 8px' }}
                      onClick={() => handleCancelJob(job.jobId)}
                    >
                      Cancel Job
                    </button>
                  )}
                </div>

                <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
                  {job.currentMilestone}
                </div>

                {/* Progress bar */}
                <div style={{
                  width: '100%',
                  height: '6px',
                  backgroundColor: 'var(--border)',
                  borderRadius: '3px',
                  overflow: 'hidden',
                  marginBottom: '0.5rem'
                }}>
                  <div
                    style={{
                      width: `${job.progressPercent}%`,
                      height: '100%',
                      backgroundColor:
                        job.status === 'completed'
                          ? '#10b981'
                          : job.status === 'failed'
                          ? '#ef4444'
                          : job.status === 'canceled'
                          ? '#64748b'
                          : 'var(--accent)',
                      transition: 'width 0.4s ease'
                    }}
                  />
                </div>

                {job.errorSummary && (
                  <div style={{ color: '#fca5a5', fontSize: '0.75rem', marginTop: '0.25rem' }}>
                    Error: {job.errorSummary}
                  </div>
                )}

                {/* Log drawer */}
                {job.logs && job.logs.length > 0 && (
                  <details style={{ marginTop: '0.5rem', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    <summary style={{ cursor: 'pointer' }}>View Execution Logs ({job.logs.length})</summary>
                    <div style={{
                      backgroundColor: '#050811',
                      padding: '0.5rem',
                      borderRadius: '4px',
                      fontFamily: 'monospace',
                      marginTop: '0.25rem',
                      maxHeight: '120px',
                      overflowY: 'auto'
                    }}>
                      {job.logs.map((log, idx) => (
                        <div key={idx} style={{ whiteSpace: 'pre-wrap' }}>{log}</div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
