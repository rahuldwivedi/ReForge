import { useState, useEffect, useRef } from 'react';
import {
  api,
  type InvestigationSummary,
  type Finding,
  type EvidenceRecord,
  type AnalysisJob
} from '../services/api.ts';

interface InvestigationDashboardProps {
  token: string;
  projectId: string;
  projectVisibility?: string;
  onToggleVisibility?: () => void;
  jobs?: AnalysisJob[];
  onGenerateBlueprint?: () => void;
  blueprintCount?: number;
  artifacts?: Array<{ _id: string; originalFilename: string; detectedFormat: string }>;
}

export function InvestigationDashboard({
  token,
  projectId,
  projectVisibility,
  onToggleVisibility,
  jobs = [],
  onGenerateBlueprint,
  blueprintCount = 0,
  artifacts = []
}: InvestigationDashboardProps) {
  const [summary, setSummary] = useState<InvestigationSummary | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [reviewFilter, setReviewFilter] = useState('');
  const [sourceArtifactFilter, setSourceArtifactFilter] = useState<string | null>(null);

  // Selected Evidence modal
  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceRecord | null>(null);

  // Review state
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [correctionNote, setCorrectionNote] = useState('');

  // Blueprint count tracking
  const [internalBlueprintCount, setInternalBlueprintCount] = useState<number>(blueprintCount ?? 0);

  useEffect(() => {
    if (blueprintCount !== undefined) {
      setInternalBlueprintCount(blueprintCount);
    }
  }, [blueprintCount]);

  // Pagination (5 records per page by default)
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const activeJob = jobs.find((j) => j.status === 'running' || j.status === 'queued');

  // Track completed jobs signature to detect when a job completes and findings should refresh
  const completedJobsSignature = jobs
    .filter((j) => j.status === 'completed')
    .map((j) => `${j.jobId}:${j.currentMilestone || ''}`)
    .sort()
    .join('|');

  const prevCompletedSignatureRef = useRef<string | null>(null);

  useEffect(() => {
    setCurrentPage(1);
  }, [categoryFilter, statusFilter, reviewFilter, search, sourceArtifactFilter]);

  useEffect(() => {
    prevCompletedSignatureRef.current = null;
    loadData();
  }, [projectId, sourceArtifactFilter]);

  useEffect(() => {
    loadFindings();
  }, [projectId, categoryFilter, statusFilter, reviewFilter, search, sourceArtifactFilter]);

  // Auto-refresh summary and findings whenever an analysis job finishes (100% / completed)
  useEffect(() => {
    if (prevCompletedSignatureRef.current === null) {
      prevCompletedSignatureRef.current = completedJobsSignature;
      return;
    }
    if (prevCompletedSignatureRef.current !== completedJobsSignature) {
      prevCompletedSignatureRef.current = completedJobsSignature;
      loadData();
      loadFindings();

      // Follow-up reload after 1.5s to ensure full data consistency
      const timer = setTimeout(() => {
        loadData();
        loadFindings();
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [completedJobsSignature]);

  async function loadData() {
    try {
      setLoading(true);
      setError(null);
      const [sum, bpRes] = await Promise.all([
        api.getInvestigationSummary(token, projectId, sourceArtifactFilter || undefined),
        api.listBlueprints(token, projectId).catch(() => ({ blueprints: [] }))
      ]);
      setSummary(sum);
      if (bpRes && Array.isArray(bpRes.blueprints)) {
        setInternalBlueprintCount(bpRes.blueprints.length);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load investigation summary');
    } finally {
      setLoading(false);
    }
  }

  async function loadFindings() {
    try {
      const res = await api.listFindings(token, projectId, {
        category: categoryFilter || undefined,
        epistemicStatus: statusFilter || undefined,
        reviewStatus: reviewFilter || undefined,
        search: search || undefined,
        sourceArtifactId: sourceArtifactFilter || undefined
      });
      setFindings(res.findings);
    } catch (err: any) {
      console.warn('Could not filter findings:', err);
    }
  }

  async function handleViewEvidence(evidenceId: string) {
    try {
      const res = await api.getEvidence(token, projectId, evidenceId);
      setSelectedEvidence(res.evidence);
    } catch (err: any) {
      setError(`Could not load evidence ${evidenceId}: ${err.message}`);
    }
  }

  async function handleReviewSubmit(findingId: string, reviewStatus: 'accepted' | 'flagged' | 'rejected') {
    try {
      const res = await api.reviewFinding(token, projectId, findingId, {
        reviewStatus,
        userCorrection: correctionNote || undefined
      });
      setFindings((prev) => prev.map((f) => (f.findingId === findingId ? res.finding : f)));
      setReviewingId(null);
      setCorrectionNote('');
      await loadData();
    } catch (err: any) {
      setError(`Failed to update review: ${err.message}`);
    }
  }

  function getEpistemicBadge(status: Finding['epistemicStatus']) {
    const config: Record<string, { bg: string; color: string; label: string }> = {
      observed: { bg: 'rgba(16, 185, 129, 0.15)', color: '#34d399', label: 'Observed' },
      inferred: { bg: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', label: 'Inferred' },
      proposed: { bg: 'rgba(249, 115, 22, 0.15)', color: '#fb923c', label: 'Proposed' },
      unknown: { bg: 'rgba(100, 116, 139, 0.2)', color: '#94a3b8', label: 'Unknown' }
    };
    const c = config[status] || config.unknown;
    return (
      <span style={{
        backgroundColor: c.bg,
        color: c.color,
        padding: '2px 8px',
        borderRadius: '4px',
        fontSize: '0.75rem',
        fontWeight: 600
      }}>
        {c.label}
      </span>
    );
  }

  function getReviewBadge(status: Finding['reviewStatus']) {
    const config: Record<string, { bg: string; color: string }> = {
      pending: { bg: 'rgba(234, 179, 8, 0.1)', color: '#facc15' },
      accepted: { bg: 'rgba(16, 185, 129, 0.1)', color: '#34d399' },
      flagged: { bg: 'rgba(239, 68, 68, 0.1)', color: '#f87171' },
      rejected: { bg: 'rgba(100, 116, 139, 0.1)', color: '#94a3b8' }
    };
    const c = config[status] || config.pending;
    return (
      <span style={{
        backgroundColor: c.bg,
        color: c.color,
        padding: '2px 6px',
        borderRadius: '3px',
        fontSize: '0.7rem'
      }}>
        {status}
      </span>
    );
  }

  function getPageNumbers(current: number, total: number): (number | string)[] {
    if (total <= 7) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    if (current <= 4) {
      return [1, 2, 3, 4, 5, '...', total];
    }
    if (current >= total - 3) {
      return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
    }
    return [1, '...', current - 1, current, current + 1, '...', total];
  }

  const totalFindings = findings.length;
  const totalPages = Math.max(1, Math.ceil(totalFindings / pageSize));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalFindings);
  const paginatedFindings = findings.slice(startIndex, endIndex);
  const pageNumbers = getPageNumbers(safeCurrentPage, totalPages);

  return (
    <div style={{ marginTop: '2rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>🔍 Investigation & Evidence Explorer</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            REA 6.9.0 static AST investigation findings, epistemic proofs, and confidence ratings.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {activeJob && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                backgroundColor: 'rgba(59, 130, 246, 0.15)',
                color: '#60a5fa',
                fontSize: '0.8125rem',
                padding: '0.4rem 0.75rem',
                borderRadius: '6px',
                fontWeight: 600
              }}
            >
              <span style={{ display: 'inline-block', animation: 'spin 1.5s linear infinite' }}>🔄</span>
              {activeJob.status === 'queued' ? 'Analysis Queued...' : `Analyzing ${activeJob.progressPercent}%...`}
            </span>
          )}
          {projectVisibility && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                backgroundColor: projectVisibility === 'public' ? 'rgba(34, 197, 94, 0.12)' : 'rgba(100, 116, 139, 0.15)',
                color: projectVisibility === 'public' ? '#22c55e' : 'var(--text-secondary)',
                border: projectVisibility === 'public' ? '1px solid rgba(34, 197, 94, 0.3)' : '1px solid var(--border)',
                fontSize: '0.8125rem',
                padding: '0.35rem 0.65rem',
                borderRadius: '6px',
                fontWeight: 600
              }}
            >
              {projectVisibility === 'public' ? '🌐 Public' : '🔒 Private'}
            </span>
          )}
          {onToggleVisibility && (
            <button
              className="btn btn-secondary"
              onClick={onToggleVisibility}
              disabled={projectVisibility !== 'public' && internalBlueprintCount === 0}
              title={projectVisibility !== 'public' && internalBlueprintCount === 0 ? 'A blueprint must be generated before publishing to the Community Showcase.' : undefined}
              style={{
                fontSize: '0.8125rem',
                opacity: projectVisibility !== 'public' && internalBlueprintCount === 0 ? 0.5 : 1,
                cursor: projectVisibility !== 'public' && internalBlueprintCount === 0 ? 'not-allowed' : 'pointer'
              }}
            >
              {projectVisibility === 'public' ? 'Make Private' : 'Publish to Showcase'}
            </button>
          )}
          {onGenerateBlueprint && (
            <button className="btn btn-primary" onClick={onGenerateBlueprint}>
              {internalBlueprintCount > 0 ? '📄 See Blueprint' : '📋 Generate Blueprint'}
            </button>
          )}
          <button className="btn btn-secondary" onClick={() => { loadData(); loadFindings(); }} disabled={loading}>
            {loading ? 'Refreshing...' : '↻ Refresh Findings'}
          </button>
        </div>
      </div>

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

      {/* Active Analysis Banner with Blob Loader */}
      {activeJob && (
        <div className="card" style={{
          padding: '1.5rem',
          marginBottom: '1.5rem',
          textAlign: 'center',
          background: 'linear-gradient(180deg, rgba(99, 102, 241, 0.08) 0%, rgba(15, 23, 42, 0.7) 100%)',
          border: '1px solid rgba(99, 102, 241, 0.35)',
          borderRadius: '8px'
        }}>
          <div className="blob-card">
            <div className="blob"></div>
          </div>
          <div style={{ fontWeight: 600, color: '#a5b4fc', fontSize: '1.05rem', marginTop: '1rem' }}>
            Analysis is currently running ({activeJob.status === 'queued' ? 'Queued' : `${activeJob.progressPercent}%`})...
          </div>
          <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
            REA 6.9.0 AST inspection in progress. Findings and evidence will appear automatically upon completion.
          </div>
        </div>
      )}

      {/* Summary Cards */}
      {summary && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem'
        }}>
          <div className="card" style={{ padding: '1rem', textAlign: 'center' }}>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--accent)' }}>
              {summary.counts.totalFindings}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              Total Findings
            </div>
          </div>

          <div className="card" style={{ padding: '1rem', textAlign: 'center' }}>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#34d399' }}>
              {summary.counts.observed}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              Observed (Proven)
            </div>
          </div>

          <div className="card" style={{ padding: '1rem', textAlign: 'center' }}>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#60a5fa' }}>
              {summary.counts.inferred}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              Inferred (AST)
            </div>
          </div>

          <div className="card" style={{ padding: '1rem', textAlign: 'center' }}>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#94a3b8' }}>
              {summary.counts.unknown}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              Unknown / Gaps
            </div>
          </div>

          <div className="card" style={{ padding: '1rem', textAlign: 'center' }}>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#fb923c' }}>
              {summary.counts.evidenceCount}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              Evidence Records
            </div>
          </div>
        </div>
      )}

      {/* Search and Filters */}
      <div className="card" style={{ padding: '1rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
          <div>
            <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Search Findings</label>
            <input
              type="text"
              className="form-control"
              placeholder="Search ID, title, or IPC..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {artifacts.length > 0 && (
            <div>
              <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Source Artifact</label>
              <select
                className="form-control"
                value={sourceArtifactFilter || ''}
                onChange={(e) => setSourceArtifactFilter(e.target.value || null)}
              >
                <option value="">All Artifacts</option>
                {artifacts.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.originalFilename} ({a.detectedFormat})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Category</label>
            <select
              className="form-control"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">All Categories</option>
              <option value="feature">Feature</option>
              <option value="api">API / IPC</option>
              <option value="security">Security</option>
              <option value="workflow">Workflow</option>
              <option value="screen">Screen</option>
              <option value="data_entity">Data Entity</option>
            </select>
          </div>

          <div>
            <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Epistemic Status</label>
            <select
              className="form-control"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="observed">Observed</option>
              <option value="inferred">Inferred</option>
              <option value="proposed">Proposed</option>
              <option value="unknown">Unknown</option>
            </select>
          </div>

          <div>
            <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Review Status</label>
            <select
              className="form-control"
              value={reviewFilter}
              onChange={(e) => setReviewFilter(e.target.value)}
            >
              <option value="">All Reviews</option>
              <option value="pending">Pending</option>
              <option value="accepted">Accepted</option>
              <option value="flagged">Flagged</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
        </div>
      </div>

      {/* Findings Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
          <thead>
            <tr style={{ backgroundColor: 'rgba(15, 23, 42, 0.8)', borderBottom: '1px solid var(--border)' }}>
              <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>ID</th>
              <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Title & Statement</th>
              <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Category</th>
              <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Epistemic Status</th>
              <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Confidence</th>
              <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Evidence</th>
              <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Review</th>
            </tr>
          </thead>
          <tbody>
            {findings.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                  {activeJob ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.85rem', padding: '1.25rem 0' }}>
                      <div className="blob-card">
                        <div className="blob"></div>
                      </div>
                      <div style={{ fontWeight: 600, color: '#60a5fa', fontSize: '0.95rem' }}>
                        Analysis is currently running ({activeJob.status === 'queued' ? 'Queued' : `${activeJob.progressPercent}%`})...
                      </div>
                      <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                        REA 6.9.0 AST inspection in progress. Findings and evidence will appear automatically upon completion.
                      </div>
                    </div>
                  ) : (
                    'No findings matching criteria. Run an investigation job above to discover features.'
                  )}
                </td>
              </tr>
            ) : (
              paginatedFindings.map((f) => (
                <tr
                  key={f.findingId}
                  style={{
                    borderBottom: '1px solid var(--border)',
                    backgroundColor: reviewingId === f.findingId ? 'rgba(30, 41, 59, 0.5)' : 'transparent'
                  }}
                >
                  <td style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--accent)' }}>
                    {f.findingId}
                  </td>
                  <td style={{ padding: '0.75rem 1rem', maxWidth: '340px' }}>
                    <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{f.title}</div>
                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', marginTop: '0.2rem' }}>
                      {f.statement}
                    </div>
                    {f.userCorrection && (
                      <div style={{ color: '#fbbf24', fontSize: '0.7rem', marginTop: '0.25rem', fontStyle: 'italic' }}>
                        Note: {f.userCorrection}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '0.75rem 1rem' }}>
                    <span style={{
                      backgroundColor: 'rgba(100, 116, 139, 0.15)',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      fontSize: '0.7rem'
                    }}>
                      {f.category}
                    </span>
                  </td>
                  <td style={{ padding: '0.75rem 1rem' }}>
                    {getEpistemicBadge(f.epistemicStatus)}
                  </td>
                  <td style={{ padding: '0.75rem 1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <span>{(f.confidence * 100).toFixed(0)}%</span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                        ({f.confidenceBasis.slice(0, 15)}...)
                      </span>
                    </div>
                  </td>
                  <td style={{ padding: '0.75rem 1rem' }}>
                    {f.evidenceIds.length === 0 ? (
                      <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>None</span>
                    ) : (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                        {f.evidenceIds.map((evId) => (
                          <button
                            key={evId}
                            style={{
                              backgroundColor: 'rgba(59, 130, 246, 0.15)',
                              color: '#60a5fa',
                              border: '1px solid rgba(59, 130, 246, 0.3)',
                              borderRadius: '4px',
                              padding: '1px 6px',
                              fontSize: '0.7rem',
                              cursor: 'pointer'
                            }}
                            onClick={() => handleViewEvidence(evId)}
                            title="Inspect underlying evidence record"
                          >
                            {evId}
                          </button>
                        ))}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '0.75rem 1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {getReviewBadge(f.reviewStatus)}
                      <button
                        className="btn btn-secondary"
                        style={{ fontSize: '0.65rem', padding: '1px 6px' }}
                        onClick={() => {
                          setReviewingId(f.findingId);
                          setCorrectionNote(f.userCorrection || '');
                        }}
                      >
                        Review
                      </button>
                    </div>

                    {reviewingId === f.findingId && (
                      <div style={{
                        marginTop: '0.5rem',
                        padding: '0.5rem',
                        backgroundColor: '#0f172a',
                        borderRadius: '4px',
                        border: '1px solid var(--border)'
                      }}>
                        <input
                          type="text"
                          className="form-control"
                          placeholder="Optional correction / note..."
                          style={{ fontSize: '0.75rem', marginBottom: '0.35rem' }}
                          value={correctionNote}
                          onChange={(e) => setCorrectionNote(e.target.value)}
                        />
                        <div style={{ display: 'flex', gap: '0.35rem' }}>
                          <button
                            className="btn btn-secondary"
                            style={{ fontSize: '0.65rem', padding: '1px 5px', color: '#34d399' }}
                            onClick={() => handleReviewSubmit(f.findingId, 'accepted')}
                          >
                            ✓ Accept
                          </button>
                          <button
                            className="btn btn-secondary"
                            style={{ fontSize: '0.65rem', padding: '1px 5px', color: '#fb923c' }}
                            onClick={() => handleReviewSubmit(f.findingId, 'flagged')}
                          >
                            ⚑ Flag
                          </button>
                          <button
                            className="btn btn-secondary"
                            style={{ fontSize: '0.65rem', padding: '1px 5px' }}
                            onClick={() => setReviewingId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Pagination Controls (20 per page) */}
        {totalFindings > 0 && (
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '0.75rem 1rem',
            backgroundColor: 'rgba(15, 23, 42, 0.85)',
            borderTop: '1px solid var(--border)',
            fontSize: '0.8125rem'
          }}>
            <div style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center' }}>
              <span>
                Showing <strong style={{ color: 'var(--text-primary)' }}>{startIndex + 1}</strong> to{' '}
                <strong style={{ color: 'var(--text-primary)' }}>{endIndex}</strong> of{' '}
                <strong style={{ color: 'var(--text-primary)' }}>{totalFindings}</strong> findings
              </span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                style={{
                  backgroundColor: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border)',
                  borderRadius: '4px',
                  padding: '2px 6px',
                  fontSize: '0.75rem',
                  marginLeft: '0.65rem',
                  cursor: 'pointer'
                }}
              >
                <option value={5}>5 per page</option>
                <option value={10}>10 per page</option>
                <option value={20}>20 per page</option>
                <option value={50}>50 per page</option>
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <button
                className="btn btn-secondary"
                style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem', opacity: safeCurrentPage <= 1 ? 0.4 : 1 }}
                disabled={safeCurrentPage <= 1}
                onClick={() => setCurrentPage(1)}
                title="First Page"
              >
                «
              </button>
              <button
                className="btn btn-secondary"
                style={{ padding: '0.25rem 0.65rem', fontSize: '0.75rem', opacity: safeCurrentPage <= 1 ? 0.4 : 1 }}
                disabled={safeCurrentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                title="Previous Page"
              >
                ‹ Prev
              </button>

              <div style={{ display: 'flex', gap: '0.25rem', margin: '0 0.25rem' }}>
                {pageNumbers.map((p, idx) => (
                  typeof p === 'number' ? (
                    <button
                      key={p}
                      className={p === safeCurrentPage ? 'btn' : 'btn btn-secondary'}
                      style={{
                        padding: '0.25rem 0.6rem',
                        fontSize: '0.75rem',
                        minWidth: '2rem',
                        textAlign: 'center',
                        fontWeight: p === safeCurrentPage ? 700 : 400
                      }}
                      onClick={() => setCurrentPage(p)}
                    >
                      {p}
                    </button>
                  ) : (
                    <span
                      key={`ellipsis-${idx}`}
                      style={{
                        padding: '0.25rem 0.35rem',
                        fontSize: '0.75rem',
                        color: 'var(--text-secondary)',
                        userSelect: 'none'
                      }}
                    >
                      …
                    </span>
                  )
                ))}
              </div>

              <button
                className="btn btn-secondary"
                style={{ padding: '0.25rem 0.65rem', fontSize: '0.75rem', opacity: safeCurrentPage >= totalPages ? 0.4 : 1 }}
                disabled={safeCurrentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                title="Next Page"
              >
                Next ›
              </button>
              <button
                className="btn btn-secondary"
                style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem', opacity: safeCurrentPage >= totalPages ? 0.4 : 1 }}
                disabled={safeCurrentPage >= totalPages}
                onClick={() => setCurrentPage(totalPages)}
                title="Last Page"
              >
                »
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Limitations & Unknowns Callout */}
      {summary && summary.limitations && (
        <div className="card" style={{
          marginTop: '1.5rem',
          backgroundColor: 'rgba(30, 41, 59, 0.4)',
          border: '1px solid var(--border)'
        }}>
          <h4 style={{ fontSize: '0.875rem', fontWeight: 600, color: '#facc15', marginBottom: '0.5rem' }}>
            ⚠️ Investigation Limitations & Epistemic Boundaries
          </h4>
          <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
            {summary.limitations.map((lim, idx) => (
              <li key={idx} style={{ marginBottom: '0.25rem' }}>{lim}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Evidence Inspection Modal */}
      {selectedEvidence && (
        <div className="modal-backdrop">
          <div className="modal" style={{ maxWidth: '650px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ fontSize: '1.125rem', fontWeight: 600 }}>
                📜 Evidence Record: {selectedEvidence.evidenceId}
              </h3>
              <button
                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '1.25rem' }}
                onClick={() => setSelectedEvidence(null)}
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.75rem', fontSize: '0.8125rem', marginBottom: '1rem' }}>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Source Locator: </span>
                <strong>
                  {selectedEvidence.sourceLocator.filePath}
                  {selectedEvidence.sourceLocator.startOffset ? `:${selectedEvidence.sourceLocator.startOffset}` : ''}
                </strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Observation Type: </span>
                <code>{selectedEvidence.observationType}</code>
              </div>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Tool: </span>
                <span>{selectedEvidence.tool} v{selectedEvidence.toolVersion}</span>
              </div>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Digest (SHA-256): </span>
                <code style={{ fontSize: '0.7rem' }}>{selectedEvidence.digest.slice(0, 16)}...</code>
              </div>
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
                Extracted AST / Data Snippet:
              </div>
              <pre style={{
                backgroundColor: '#050811',
                padding: '0.75rem',
                borderRadius: '6px',
                fontFamily: 'monospace',
                fontSize: '0.75rem',
                overflowX: 'auto',
                maxHeight: '260px'
              }}>
                {selectedEvidence.dataSnippet}
              </pre>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" onClick={() => setSelectedEvidence(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
