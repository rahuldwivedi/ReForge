import React, { useState, useEffect } from 'react';
import { api, BlueprintSummary, BlueprintDetail, BlueprintValidation, GenerateBlueprintDto, BlueprintExport, ProgressTracker, ProgressTask, Capabilities } from '../services/api';
import { MarkdownViewer } from './MarkdownViewer';
import { ConfirmationModal } from './ConfirmationModal';

interface BlueprintDashboardProps {
  projectId: string;
  projectName?: string;
  token: string;
  onBack: () => void;
  initialShowGenerateModal?: boolean;
  onCloseGenerateModal?: () => void;
}

type ViewMode = 'documents' | 'exports' | 'progress';

const STATUS_COLORS: Record<string, string> = {
  not_started: '#94a3b8',
  in_progress: '#3b82f6',
  in_review: '#f59e0b',
  done: '#10b981',
  blocked: '#ef4444'
};

const STATUS_LABELS: Record<string, string> = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  in_review: 'In Review',
  done: 'Done',
  blocked: 'Blocked'
};

export const BlueprintDashboard: React.FC<BlueprintDashboardProps> = ({
  projectId,
  projectName,
  token,
  onBack,
  initialShowGenerateModal,
  onCloseGenerateModal,
}) => {
  const [blueprints, setBlueprints] = useState<BlueprintSummary[]>([]);
  const [downloadingBpId, setDownloadingBpId] = useState<string | null>(null);
  const [selectedBlueprint, setSelectedBlueprint] = useState<BlueprintDetail | null>(null);
  const [selectedDocument, setSelectedDocument] = useState<{ path: string; content: string } | null>(null);
  const [validation, setValidation] = useState<BlueprintValidation | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const getAIConsent = () => ({
    externalLlmEnabled: true,
    acknowledgedConsent: true,
    consentGrantedAt: new Date().toISOString(),
    allowedProviders: ['openai-compatible', 'mock'],
    redactionRulesAcknowledged: true,
  });
  const [generateForm, setGenerateForm] = useState<GenerateBlueprintDto>({
    sourceArtifactId: '',
    reviewedFindingIds: [],
    generationOptions: {
      enableAI: true,
      deterministic: false,
      aiProvider: 'external',
      consent: {
        externalLlmEnabled: true,
        acknowledgedConsent: true,
        consentGrantedAt: new Date().toISOString(),
        allowedProviders: ['openai-compatible', 'mock'],
        redactionRulesAcknowledged: true,
      }
    }
  });
  const [sourceArtifacts, setSourceArtifacts] = useState<Array<{ _id: string; originalFilename: string }>>([]);
  const [findings, setFindings] = useState<Array<{ findingId: string; title: string; reviewStatus: string }>>([]);
  const [showGenerateModal, setShowGenerateModal] = useState(initialShowGenerateModal ?? false);
  const [acceptingAll, setAcceptingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);

  useEffect(() => {
    api.getCapabilities()
      .then(caps => {
        setCapabilities(caps);
        if (caps.aiProvider?.available) {
          setGenerateForm(prev => ({
            ...prev,
            generationOptions: {
              enableAI: true,
              deterministic: false,
              aiProvider: 'external',
              consent: getAIConsent()
            }
          }));
        } else {
          setGenerateForm(prev => ({
            ...prev,
            generationOptions: {
              enableAI: false,
              deterministic: true
            }
          }));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (initialShowGenerateModal) {
      setShowGenerateModal(true);
    }
  }, [initialShowGenerateModal]);

  const handleCloseModal = () => {
    setShowGenerateModal(false);
    if (onCloseGenerateModal) {
      onCloseGenerateModal();
    }
  };
  
  // Export state
  const [exports, setExports] = useState<BlueprintExport[]>([]);
  const [exportLoading, setExportLoading] = useState(false);
  const [generatingExport, setGeneratingExport] = useState(false);
  
  // Progress tracker state
  const [tracker, setTracker] = useState<ProgressTracker | null>(null);
  const [trackerLoading, setTrackerLoading] = useState(false);
  const [updatingTask, setUpdatingTask] = useState<string | null>(null);
  const [taskPage, setTaskPage] = useState(1);
  const [taskPageSize, setTaskPageSize] = useState(5);
  
  // View mode
  const [viewMode, setViewMode] = useState<ViewMode>('documents');

  useEffect(() => {
    setSelectedBlueprint(null);
    setSelectedDocument(null);
    setValidation(null);
    setTracker(null);
    setExports([]);
    setError(null);
    setGenerateForm({
      sourceArtifactId: '',
      reviewedFindingIds: [],
      generationOptions: { deterministic: true }
    });
    loadBlueprints();
    loadSourceArtifacts();
    loadFindings();
  }, [projectId, token]);

  useEffect(() => {
    if (selectedBlueprint) {
      loadExports();
      loadTracker();
    }
  }, [selectedBlueprint, token]);

  const loadBlueprints = async () => {
    try {
      const res = await api.listBlueprints(token, projectId);
      setBlueprints(res.blueprints);
    } catch (err) {
      setError('Failed to load blueprints');
    }
  };

  const loadSourceArtifacts = async () => {
    try {
      const res = await api.listArtifacts(token, projectId);
      setSourceArtifacts(res.artifacts);
      if (res.artifacts.length > 0) {
        setGenerateForm(prev => ({
          ...prev,
          sourceArtifactId: prev.sourceArtifactId || res.artifacts[0]._id
        }));
      }
    } catch (err) {
      // Ignore
    }
  };

  const loadFindings = async () => {
    try {
      const res = await api.listFindings(token, projectId);
      setFindings(res.findings);
      // Only include findings that have been reviewed and accepted
      const acceptedIds = res.findings.filter(f => f.reviewStatus === 'accepted').map(f => f.findingId);
      setGenerateForm(prev => ({
        ...prev,
        reviewedFindingIds: prev.reviewedFindingIds.length > 0 ? prev.reviewedFindingIds : acceptedIds
      }));
    } catch (err) {
      // Ignore
    }
  };

  const handleAcceptAllFindings = async () => {
    setAcceptingAll(true);
    setError(null);
    try {
      const unaccepted = findings.filter(f => f.reviewStatus !== 'accepted');
      await Promise.all(
        unaccepted.map(f =>
          api.reviewFinding(token, projectId, f.findingId, { reviewStatus: 'accepted' })
        )
      );
      const res = await api.listFindings(token, projectId);
      setFindings(res.findings);
      setGenerateForm(prev => ({
        ...prev,
        reviewedFindingIds: res.findings.map(f => f.findingId)
      }));
    } catch (err: any) {
      setError(err.message || 'Failed to accept findings');
    } finally {
      setAcceptingAll(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setError(null);
    try {
      await api.generateBlueprint(token, projectId, generateForm);
      setGenerating(false);
      handleCloseModal();
      const defaultGenOptions = capabilities?.aiProvider?.available
        ? { enableAI: true, deterministic: false, aiProvider: 'external' as const, consent: getAIConsent() }
        : { enableAI: false, deterministic: true };
      setGenerateForm({ sourceArtifactId: '', reviewedFindingIds: [], generationOptions: defaultGenOptions });
      await loadBlueprints();
    } catch (err) {
      setGenerating(false);
      setError(err instanceof Error ? err.message : 'Generation failed');
    }
  };

  const handleSelectBlueprint = async (bp: BlueprintSummary) => {
    setLoading(true);
    try {
      const [detailRes, valRes] = await Promise.all([
        api.getBlueprint(token, projectId, bp.blueprintId),
        api.validateBlueprint(token, projectId, bp.blueprintId)
      ]);
      setSelectedBlueprint(detailRes.blueprint);
      setValidation(valRes);
      setSelectedDocument(null);
      setTaskPage(1);
    } catch (err) {
      setError('Failed to load blueprint details');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectDocument = async (docPath: string) => {
    if (!selectedBlueprint) return;
    try {
      setError(null);
      const res = await api.getBlueprintDocument(token, projectId, selectedBlueprint.blueprintId, docPath);
      setSelectedDocument({ path: docPath, content: res.content });
    } catch (err) {
      setError('Failed to load document');
    }
  };

  const handleDeleteBlueprint = (bpId: string) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Delete Blueprint',
      message: 'Are you sure you want to delete this blueprint? This action cannot be undone.',
      confirmLabel: 'Delete Blueprint',
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          await api.deleteBlueprint(token, projectId, bpId);
          await loadBlueprints();
          if (selectedBlueprint?.blueprintId === bpId) {
            setSelectedBlueprint(null);
            setValidation(null);
          }
        } catch (err) {
          setError('Failed to delete blueprint');
        }
      }
    });
  };

  // Export handlers
  const loadExports = async () => {
    if (!selectedBlueprint) return;
    setExportLoading(true);
    try {
      const res = await api.listBlueprintExports(token, projectId, selectedBlueprint.blueprintId);
      setExports(res.exports);
    } catch (err) {
      setError('Failed to load exports');
    } finally {
      setExportLoading(false);
    }
  };

  const handleGenerateExport = async () => {
    if (!selectedBlueprint) return;
    setGeneratingExport(true);
    setError(null);
    try {
      const res = await api.generateBlueprintExport(token, projectId, selectedBlueprint.blueprintId);
      setGeneratingExport(false);
      await loadExports();
      // Poll for completion
      pollExport(res.exportId);
    } catch (err) {
      setGeneratingExport(false);
      setError(err instanceof Error ? err.message : 'Export generation failed');
    }
  };

  const pollExport = async (exportId: string) => {
    const maxAttempts = 60;
    for (let i = 0; i < maxAttempts; i++) {
      await new Promise(r => setTimeout(r, 2000));
      try {
        const res = await api.getBlueprintExport(token, projectId, selectedBlueprint!.blueprintId, exportId);
        if (res.export.status === 'completed' || res.export.status === 'failed') {
          await loadExports();
          break;
        }
      } catch (err) {
        break;
      }
    }
  };

  const handleDownloadExport = async (exportId: string) => {
    try {
      const blob = await api.downloadBlueprintExport(token, projectId, selectedBlueprint!.blueprintId, exportId);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const projectName = selectedBlueprint?.project?.name;
      const safeProjectName = projectName
        ? projectName.replace(/[/\\?%*:|"<>]/g, '-').trim()
        : `${selectedBlueprint!.blueprintId}-export-${exportId}`;
      a.download = `${safeProjectName}.zip`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const handleDeleteExport = (exportId: string) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Delete Export',
      message: 'Are you sure you want to delete this blueprint export archive?',
      confirmLabel: 'Delete Export',
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          await api.deleteBlueprintExport(token, projectId, selectedBlueprint!.blueprintId, exportId);
          await loadExports();
        } catch (err) {
          setError('Failed to delete export');
        }
      }
    });
  };

  const handleQuickDownload = async (bpId: string, name?: string) => {
    setDownloadingBpId(bpId);
    setError(null);
    try {
      const res = await api.generateBlueprintExport(token, projectId, bpId);
      const exportId = res.exportId;
      let status = res.status;

      // Poll until completed (up to 30 attempts of 500ms = 15s max)
      if (status !== 'completed') {
        for (let i = 0; i < 30; i++) {
          await new Promise(r => setTimeout(r, 500));
          const check = await api.getBlueprintExport(token, projectId, bpId, exportId);
          if (check.export.status === 'completed') {
            status = 'completed';
            break;
          }
          if (check.export.status === 'failed') {
            throw new Error(check.export.errorMessage || 'Export generation failed');
          }
        }
      }

      if (status !== 'completed') {
        throw new Error('Export generation timed out');
      }

      const blob = await api.downloadBlueprintExport(token, projectId, bpId, exportId);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const fileBase = (name || projectName || bpId).replace(/[/\\?%*:|"<>]/g, '-').trim();
      a.download = `${fileBase}-blueprint.zip`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: any) {
      setError(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloadingBpId(null);
    }
  };

  // Progress tracker handlers
  const loadTracker = async () => {
    if (!selectedBlueprint) return;
    setTrackerLoading(true);
    try {
      const res = await api.getProgressTracker(token, projectId, selectedBlueprint.blueprintId);
      setTracker(res.tracker);
    } catch (err) {
      // Tracker might not exist yet
      setTracker(null);
    } finally {
      setTrackerLoading(false);
    }
  };

  const handleGenerateTracker = async () => {
    if (!selectedBlueprint) return;
    setTrackerLoading(true);
    setError(null);
    try {
      const res = await api.generateProgressTracker(token, projectId, selectedBlueprint.blueprintId);
      setTracker(res.tracker);
      setTaskPage(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tracker generation failed');
    } finally {
      setTrackerLoading(false);
    }
  };

  const handleUpdateTaskStatus = async (taskId: string, status: ProgressTask['status']) => {
    if (!tracker) return;
    setUpdatingTask(taskId);
    setError(null);
    try {
      const res = await api.updateTaskStatus(token, projectId, selectedBlueprint!.blueprintId, taskId, { status });
      setTracker(res.tracker);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update task status');
    } finally {
      setUpdatingTask(null);
    }
  };

  const getStatusColor = (status: string) => STATUS_COLORS[status] || '#94a3b8';
  const getStatusLabel = (status: string) => STATUS_LABELS[status] || status;

  if (!selectedBlueprint) {
    return (
      <div className="blueprint-dashboard">
        <div className="dashboard-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <button onClick={onBack} className="btn btn-secondary btn-back" style={{ marginBottom: '0.75rem' }}>
              ← Back to Project
            </button>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 700 }}>Development Blueprints</h1>
          </div>
          <button onClick={() => setShowGenerateModal(true)} className="btn btn-primary" disabled={generating}>
            {generating ? 'Generating...' : '+ Generate Blueprint'}
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <div className="blueprint-list">
          {blueprints.length === 0 ? (
            <div className="empty-state">
              <p>No blueprints generated yet.</p>
              <p>Click "Generate Blueprint" to create one from reviewed findings.</p>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Blueprint ID</th>
                  <th>Revision</th>
                  <th>Status</th>
                  <th>Quality</th>
                  <th>Generated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {blueprints.map(bp => (
                  <tr key={bp.blueprintId} onClick={() => handleSelectBlueprint(bp)} style={{ cursor: 'pointer' }}>
                    <td>{bp.blueprintId}</td>
                    <td>{bp.revision}</td>
                    <td><span className={`status-badge status-${bp.status}`}>{bp.status}</span></td>
                    <td><span className={`quality-badge quality-${bp.quality.status}`}>{bp.quality.status}</span></td>
                    <td>{bp.generatedAt ? new Date(bp.generatedAt).toLocaleString() : bp.createdAt}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleQuickDownload(bp.blueprintId, projectName || bp.blueprintId);
                          }}
                          className="btn btn-primary btn-sm"
                          disabled={downloadingBpId === bp.blueprintId}
                          style={{ fontSize: '0.75rem', padding: '0.25rem 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                        >
                          {downloadingBpId === bp.blueprintId ? '⏳ Preparing...' : '⬇️ Download'}
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDeleteBlueprint(bp.blueprintId); }}
                          className="btn btn-danger btn-sm"
                          style={{ fontSize: '0.75rem', padding: '0.25rem 0.65rem' }}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {showGenerateModal && (
          <div className="modal-backdrop" onClick={handleCloseModal}>
            <div className="modal" style={{ maxWidth: '640px', width: '100%', maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 600 }}>Generate Blueprint</h2>
                <button
                  type="button"
                  style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '1.25rem', lineHeight: 1 }}
                  onClick={handleCloseModal}
                >
                  ✕
                </button>
              </div>
              <form onSubmit={handleGenerate}>
                <div className="form-group">
                  <label>Source Artifact</label>
                  <select
                    className="form-control"
                    value={generateForm.sourceArtifactId}
                    onChange={e => setGenerateForm({ ...generateForm, sourceArtifactId: e.target.value })}
                    required
                  >
                    <option value="">Select artifact...</option>
                    {sourceArtifacts.map(a => (
                      <option key={a._id} value={a._id}>{a.originalFilename}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.375rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <label style={{ margin: 0, fontWeight: 600 }}>
                      Reviewed Findings to Include ({generateForm.reviewedFindingIds.length} accepted selected)
                    </label>
                    {findings.some(f => f.reviewStatus !== 'accepted') && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={handleAcceptAllFindings}
                        disabled={acceptingAll}
                        title="Mark all pending findings as accepted so they can be compiled into the blueprint"
                      >
                        {acceptingAll ? 'Accepting...' : '✓ Accept All Findings'}
                      </button>
                    )}
                  </div>
                  <div
                    className="checkbox-group"
                    style={{
                      maxHeight: '220px',
                      overflowY: 'auto',
                      border: '1px solid var(--border)',
                      borderRadius: '0.375rem',
                      padding: '0.75rem',
                      backgroundColor: 'var(--bg-primary)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                    }}
                  >
                    {findings.length === 0 ? (
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>No findings available.</span>
                    ) : (
                      findings.map(f => {
                        const isAccepted = f.reviewStatus === 'accepted';
                        return (
                          <label
                            key={f.findingId}
                            style={{
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: '0.5rem',
                              cursor: isAccepted ? 'pointer' : 'not-allowed',
                              fontSize: '0.8125rem',
                              opacity: isAccepted ? 1 : 0.65
                            }}
                          >
                            <input
                              type="checkbox"
                              disabled={!isAccepted}
                              checked={generateForm.reviewedFindingIds.includes(f.findingId)}
                              onChange={e => {
                                const ids = [...generateForm.reviewedFindingIds];
                                if (e.target.checked) ids.push(f.findingId);
                                else ids.splice(ids.indexOf(f.findingId), 1);
                                setGenerateForm({ ...generateForm, reviewedFindingIds: ids });
                              }}
                              style={{ marginTop: '3px' }}
                            />
                            <span>
                              <code style={{ color: isAccepted ? '#10b981' : '#facc15' }}>[{f.reviewStatus}]</code> <strong>{f.findingId}</strong>: {f.title}
                              {!isAccepted && <span style={{ color: 'var(--text-secondary)', marginLeft: '0.5rem', fontSize: '0.75rem' }}>(must be accepted)</span>}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
                <div className="form-group" style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
                  <label style={{ fontSize: '0.875rem', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
                    Preferred Tech Stack <span style={{ fontWeight: 400, color: 'var(--text-secondary)', fontSize: '0.75rem' }}>(Optional — ReForge auto-recommends if omitted)</span>
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', marginTop: '0.375rem' }}>
                    <div>
                      <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Frontend</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. React / Next.js"
                        value={generateForm.targetStack?.frontend || ''}
                        onChange={e => setGenerateForm({
                          ...generateForm,
                          targetStack: { ...generateForm.targetStack, frontend: e.target.value }
                        })}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Backend</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. NestJS / FastAPI"
                        value={generateForm.targetStack?.backend || ''}
                        onChange={e => setGenerateForm({
                          ...generateForm,
                          targetStack: { ...generateForm.targetStack, backend: e.target.value }
                        })}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Database</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. PostgreSQL / MongoDB"
                        value={generateForm.targetStack?.database || ''}
                        onChange={e => setGenerateForm({
                          ...generateForm,
                          targetStack: { ...generateForm.targetStack, database: e.target.value }
                        })}
                      />
                    </div>
                  </div>
                </div>
                <div className="form-group" style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
                  <label style={{ fontSize: '0.875rem', fontWeight: 600, display: 'block', marginBottom: '0.5rem' }}>
                    Generation Engine
                  </label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <label style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.625rem',
                      cursor: 'pointer',
                      fontSize: '0.875rem',
                      padding: '0.625rem 0.75rem',
                      borderRadius: '6px',
                      backgroundColor: generateForm.generationOptions?.enableAI ? 'rgba(168, 85, 247, 0.12)' : 'rgba(255, 255, 255, 0.02)',
                      border: '1px solid ' + (generateForm.generationOptions?.enableAI ? 'rgba(168, 85, 247, 0.4)' : 'var(--border)')
                    }}>
                      <input
                        type="radio"
                        name="genEngine1"
                        style={{ marginTop: '0.2rem' }}
                        checked={generateForm.generationOptions?.enableAI === true}
                        onChange={() => setGenerateForm({
                          ...generateForm,
                          generationOptions: {
                            enableAI: true,
                            deterministic: false,
                            aiProvider: 'external',
                            consent: getAIConsent()
                          }
                        })}
                      />
                      <div>
                        <div style={{ fontWeight: 600, color: '#c084fc', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                          <span>⚡ AI-Enriched Modernization</span>
                          {capabilities?.aiProvider?.available && (
                            <span style={{ fontSize: '0.75rem', fontWeight: 400, color: 'var(--text-secondary)' }}>
                              ({capabilities.aiProvider.providerName} · {capabilities.aiProvider.model})
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.125rem' }}>
                          Deep AI reasoning: Mermaid topology & state diagrams, PostgreSQL DDLs, gap advisory, and autonomous coding agent instructions.
                        </div>
                      </div>
                    </label>

                    <label style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.625rem',
                      cursor: 'pointer',
                      fontSize: '0.875rem',
                      padding: '0.625rem 0.75rem',
                      borderRadius: '6px',
                      backgroundColor: !generateForm.generationOptions?.enableAI ? 'rgba(100, 116, 139, 0.12)' : 'rgba(255, 255, 255, 0.02)',
                      border: '1px solid ' + (!generateForm.generationOptions?.enableAI ? 'rgba(100, 116, 139, 0.4)' : 'var(--border)')
                    }}>
                      <input
                        type="radio"
                        name="genEngine1"
                        style={{ marginTop: '0.2rem' }}
                        checked={!generateForm.generationOptions?.enableAI}
                        onChange={() => setGenerateForm({
                          ...generateForm,
                          generationOptions: {
                            enableAI: false,
                            deterministic: true
                          }
                        })}
                      />
                      <div>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                          🛡️ Offline Deterministic
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.125rem' }}>
                          Pure rule-based static extraction from AST/binary metadata without external AI calls.
                        </div>
                      </div>
                    </label>
                  </div>
                </div>
                {generating && (
                  <div style={{ textAlign: 'center', padding: '1.25rem 0' }}>
                    <div className="blob-card">
                      <div className="blob"></div>
                    </div>
                    <div style={{ fontWeight: 600, color: generateForm.generationOptions?.enableAI ? '#c084fc' : '#60a5fa', marginTop: '0.85rem', fontSize: '0.95rem' }}>
                      {generateForm.generationOptions?.enableAI
                        ? '⚡ AI is synthesizing deep architectural blueprint & documents...'
                        : '🛡️ Synthesizing deterministic blueprint & documents...'}
                    </div>
                    <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
                      Generating 20-file blueprint suite with PRD, architecture, schemas, and tasks...
                    </div>
                  </div>
                )}
                {error && <div className="alert alert-error" style={{ marginBottom: '1rem' }}>{error}</div>}
                <div className="modal-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.25rem' }}>
                  <button type="button" className="btn btn-secondary" onClick={handleCloseModal} disabled={generating}>Cancel</button>
                  <button type="submit" className="btn btn-primary" disabled={generating || !generateForm.sourceArtifactId}>
                    {generating ? 'Generating...' : 'Generate'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        <ConfirmationModal
          isOpen={!!confirmDialog?.isOpen}
          title={confirmDialog?.title}
          message={confirmDialog?.message || ''}
          confirmLabel={confirmDialog?.confirmLabel}
          onConfirm={confirmDialog?.onConfirm || (() => {})}
          onCancel={() => setConfirmDialog(null)}
        />
      </div>
    );
  }

  return (
    <div className="blueprint-dashboard">
      <div className="dashboard-header blueprint-dashboard-header-centered">
        <div style={{ justifySelf: 'start' }}>
          <button
            type="button"
            onClick={() => setSelectedBlueprint(null)}
            className="btn btn-secondary btn-sm"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', whiteSpace: 'nowrap' }}
          >
            ← Back to All Blueprints
          </button>
        </div>

        <div style={{ justifySelf: 'center', textAlign: 'center' }}>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0, lineHeight: 1.2, color: 'var(--text-primary)' }}>
            {selectedBlueprint.project.name}
          </h1>
        </div>

        <div className="blueprint-meta" style={{ justifySelf: 'end', display: 'flex', alignItems: 'center', gap: '0.6rem', whiteSpace: 'nowrap' }}>
          <span className={`status-badge status-${selectedBlueprint.status}`}>{selectedBlueprint.status}</span>
          <span className={`quality-badge quality-${selectedBlueprint.quality.status}`}>{selectedBlueprint.quality.status}</span>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', background: 'var(--bg-card)', padding: '0.2rem 0.5rem', borderRadius: '0.25rem', border: '1px solid var(--border)' }}>
            Revision {selectedBlueprint.revision}
          </span>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => handleQuickDownload(selectedBlueprint.blueprintId, selectedBlueprint.project?.name || projectName || selectedBlueprint.blueprintId)}
            disabled={downloadingBpId === selectedBlueprint.blueprintId}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 500, padding: '0.3rem 0.75rem', fontSize: '0.8125rem' }}
          >
            {downloadingBpId === selectedBlueprint.blueprintId ? (
              <>⏳ Preparing ZIP...</>
            ) : (
              <>⬇️ Download</>
            )}
          </button>
        </div>
      </div>

      <div className="dashboard-toolbar">
        <div className="toolbar-tabs">
          <button 
            className={`tab-btn ${viewMode === 'documents' ? 'active' : ''}`}
            onClick={() => { setViewMode('documents'); setError(null); }}
          >
            📄 Documents
          </button>
          <button 
            className={`tab-btn ${viewMode === 'progress' ? 'active' : ''}`}
            onClick={() => { setViewMode('progress'); setError(null); }}
          >
            📊 Progress
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: '1.1rem', lineHeight: 1 }}
            title="Dismiss error"
          >
            ✕
          </button>
        </div>
      )}

      {viewMode === 'documents' && (
        <div className="blueprint-content">
          <aside className="document-sidebar">
            <h3>Documents</h3>
            <ul className="document-tree">
              {[
                { section: '00-START-HERE', docs: ['README.md', 'HOW-TO-USE.md', 'FIRST-PROMPT.md'] },
                { section: '01-ANALYSIS', docs: ['APP-ANALYSIS.md', 'FEATURE-INVENTORY.md', 'SCREEN-INVENTORY.md', 'USER-FLOWS.md', 'EVIDENCE-REGISTER.md', 'UNKNOWNS-AND-ASSUMPTIONS.md'] },
                { section: '02-REQUIREMENTS', docs: ['PRD.md', 'FUNCTIONAL-REQUIREMENTS.md', 'NON-FUNCTIONAL-REQUIREMENTS.md', 'ROLES-AND-PERMISSIONS.md'] },
                { section: '03-UI-UX', docs: ['SCREEN-SPECIFICATIONS.md', 'NAVIGATION.md', 'DESIGN-SYSTEM.md'] },
                { section: '04-ARCHITECTURE', docs: ['SYSTEM-ARCHITECTURE.md', 'DATABASE-SCHEMA.md', 'API-CONTRACTS.md', 'INTEGRATIONS.md', 'SECURITY-ARCHITECTURE.md'] },
                { section: '06-ROADMAP', docs: ['ROADMAP.md', 'PHASES.md', 'TASK-BREAKDOWN.md', 'DEPENDENCIES.md'] },
                { section: '07-PROGRESS', docs: ['PROGRESS_TRACKER.md', 'DECISIONS.md', 'BLOCKERS.md'] },
                { section: '08-TESTING', docs: ['ACCEPTANCE-CRITERIA.md', 'TEST-PLAN.md'] },
                { section: '09-AGENT-HANDOFF', docs: ['AGENTS.md', 'CLAUDE.md', 'PHASE-PROMPTS.md', 'IMPLEMENTATION-RULES.md'] }
              ].map(group => (
                <li key={group.section} className="doc-section">
                  <strong>{group.section}</strong>
                  <ul>
                    {group.docs.map(doc => {
                      const docPath = doc === 'README.md' ? 'README.md' : `${group.section}/${doc}`;
                      const isActive = selectedDocument?.path === docPath || (doc === 'README.md' && (selectedDocument?.path === 'README.md' || selectedDocument?.path === '00-START-HERE/README.md'));
                      return (
                        <li key={doc}>
                          <button
                            className={`doc-link ${isActive ? 'active' : ''}`}
                            onClick={() => handleSelectDocument(docPath)}
                          >
                            {doc}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ul>
          </aside>

          <main className="document-content">
            {loading ? (
              <div className="loading">Loading document...</div>
            ) : selectedDocument ? (
              <MarkdownViewer content={selectedDocument.content} docPath={selectedDocument.path} />
            ) : (
              <div className="content-placeholder">
                <h2>{selectedBlueprint.project.name}</h2>
                <p>{selectedBlueprint.project.description}</p>
                <div className="quick-stats">
                  <div className="stat"><strong>{selectedBlueprint.counts.findings}</strong> Findings</div>
                  <div className="stat"><strong>{selectedBlueprint.counts.evidence}</strong> Evidence Records</div>
                  <div className="stat"><strong>{selectedBlueprint.counts.requirements}</strong> Requirements</div>
                  <div className="stat"><strong>{selectedBlueprint.counts.tasks}</strong> Tasks</div>
                  <div className="stat"><strong>{selectedBlueprint.counts.phases}</strong> Phases</div>
                </div>
                {validation && (
                  <div className="validation-summary">
                    <h3>Validation</h3>
                    <div className={`validation-status ${validation.passed ? 'passed' : 'failed'}`}>
                      {validation.passed ? '✅ Passed' : '❌ Failed'}
                    </div>
                    {validation.errors.length > 0 && (
                      <ul className="error-list">
                        {validation.errors.map((e, i) => <li key={i}>{e}</li>)}
                      </ul>
                    )}
                    {validation.warnings.length > 0 && (
                      <ul className="warning-list">
                        {validation.warnings.map((w, i) => <li key={i}>{w}</li>)}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}
          </main>
        </div>
      )}

      {viewMode === 'exports' && (
        <div className="exports-view">
          <div className="exports-header">
            <h2>Blueprint Exports</h2>
            <button 
              className="btn btn-primary" 
              onClick={handleGenerateExport}
              disabled={generatingExport || !selectedBlueprint}
            >
              {generatingExport ? 'Generating...' : 'Generate Export'}
            </button>
          </div>

          {exportLoading ? (
            <div className="loading">Loading exports...</div>
          ) : exports.length === 0 ? (
            <div className="empty-state">
              <p>No exports generated yet.</p>
              <p>Click "Generate Export" to create a ZIP archive of the blueprint documentation.</p>
            </div>
          ) : (
            <table className="exports-table">
              <thead>
                <tr>
                  <th>Export ID</th>
                  <th>Blueprint Revision</th>
                  <th>Status</th>
                  <th>Documents</th>
                  <th>Size</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {exports.map(exp => (
                  <tr key={exp.exportId}>
                    <td><code>{exp.exportId}</code></td>
                    <td>{exp.blueprintRevision}</td>
                    <td>
                      <span className={`status-badge status-${exp.status}`}>{exp.status}</span>
                    </td>
                    <td>{exp.manifest?.totalDocuments || 0}</td>
                    <td>{exp.fileSizeBytes ? `${Math.round(exp.fileSizeBytes / 1024)} KB` : '-'}</td>
                    <td>{new Date(exp.createdAt).toLocaleString()}</td>
                    <td>
                      <div className="action-buttons">
                        {exp.status === 'completed' && (
                          <button 
                            className="btn btn-primary btn-sm"
                            onClick={() => handleDownloadExport(exp.exportId)}
                          >
                            Download
                          </button>
                        )}
                        <button 
                          className="btn btn-danger btn-sm"
                          onClick={() => handleDeleteExport(exp.exportId)}
                          disabled={exp.status === 'generating'}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {viewMode === 'progress' && (
        <div className="progress-view">
          <div className="progress-header">
            <h2>Progress Tracker</h2>
            {tracker ? (
              <>
                <span className="progress-summary">
                  {tracker.completedTasks} / {tracker.totalTasks} tasks completed ({tracker.progressPercent}%)
                </span>
                <div className="progress-bar">
                  <div 
                    className="progress-fill" 
                    style={{ width: `${tracker.progressPercent}%` }}
                  />
                </div>
              </>
            ) : (
              <button 
                className="btn-primary"
                onClick={handleGenerateTracker}
                disabled={trackerLoading || !selectedBlueprint}
              >
                {trackerLoading ? 'Generating...' : 'Generate Progress Tracker'}
              </button>
            )}
          </div>

          {tracker && (
            <div className="progress-content">
              <div className="progress-stats">
                <div className="stat-card completed">
                  <span className="stat-value">{tracker.completedTasks}</span>
                  <span className="stat-label">Completed</span>
                </div>
                <div className="stat-card in-progress">
                  <span className="stat-value">{tracker.inProgressTasks}</span>
                  <span className="stat-label">In Progress</span>
                </div>
                <div className="stat-card in-review">
                  <span className="stat-value">{tracker.inReviewTasks}</span>
                  <span className="stat-label">In Review</span>
                </div>
                <div className="stat-card blocked">
                  <span className="stat-value">{tracker.blockedTasks}</span>
                  <span className="stat-label">Blocked</span>
                </div>
                <div className="stat-card not-started">
                  <span className="stat-value">{tracker.notStartedTasks}</span>
                  <span className="stat-label">Not Started</span>
                </div>
              </div>

              <div className="progress-tasks">
                {(() => {
                  const tasks = tracker.tasks;
                  const totalTasks = tasks.length;
                  const totalTaskPages = Math.max(1, Math.ceil(totalTasks / taskPageSize));
                  const safeTaskPage = Math.min(Math.max(1, taskPage), totalTaskPages);
                  const startTaskIndex = (safeTaskPage - 1) * taskPageSize;
                  const endTaskIndex = Math.min(startTaskIndex + taskPageSize, totalTasks);
                  const paginatedTasks = tasks.slice(startTaskIndex, endTaskIndex);

                  const getTaskPageNumbers = (current: number, total: number): (number | string)[] => {
                    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
                    if (current <= 4) return [1, 2, 3, 4, 5, '...', total];
                    if (current >= total - 3) return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
                    return [1, '...', current - 1, current, current + 1, '...', total];
                  };
                  const taskPageNumbers = getTaskPageNumbers(safeTaskPage, totalTaskPages);

                  return (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <h3 style={{ margin: 0 }}>Tasks ({totalTasks})</h3>
                        {totalTasks > 0 && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                            <span>Rows per page:</span>
                            <select
                              value={taskPageSize}
                              onChange={(e) => {
                                setTaskPageSize(Number(e.target.value));
                                setTaskPage(1);
                              }}
                              style={{
                                backgroundColor: 'var(--bg-card)',
                                color: 'var(--text-primary)',
                                border: '1px solid var(--border)',
                                borderRadius: '4px',
                                padding: '2px 6px',
                                fontSize: '0.75rem',
                                cursor: 'pointer'
                              }}
                            >
                              <option value={5}>5 per page</option>
                              <option value={10}>10 per page</option>
                              <option value={20}>20 per page</option>
                              <option value={50}>50 per page</option>
                            </select>
                          </div>
                        )}
                      </div>

                      {trackerLoading ? (
                        <div className="loading">Loading tracker...</div>
                      ) : (
                        <>
                          <table className="progress-table">
                            <thead>
                              <tr>
                                <th>Task ID</th>
                                <th>Phase</th>
                                <th>Title</th>
                                <th>Dependencies</th>
                                <th>Status</th>
                                <th>Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {paginatedTasks.map(task => (
                                <tr key={task.taskId}>
                                  <td><code>{task.taskId}</code></td>
                                  <td>{task.phaseId}</td>
                                  <td>{task.title}</td>
                                  <td>
                                    {task.dependsOn.length > 0 ? (
                                      <span className="deps-badge">{task.dependsOn.join(', ')}</span>
                                    ) : (
                                      <span className="text-muted">—</span>
                                    )}
                                  </td>
                                  <td>
                                    <span 
                                      className="task-status-badge"
                                      style={{ backgroundColor: getStatusColor(task.status) }}
                                    >
                                      {getStatusLabel(task.status)}
                                    </span>
                                  </td>
                                  <td>
                                    <select
                                      value={task.status}
                                      onChange={(e) => handleUpdateTaskStatus(task.taskId, e.target.value as any)}
                                      disabled={updatingTask === task.taskId}
                                      className="status-select"
                                    >
                                      <option value="not_started">Not Started</option>
                                      <option value="in_progress">In Progress</option>
                                      <option value="in_review">In Review</option>
                                      <option value="done">Done</option>
                                      <option value="blocked">Blocked</option>
                                    </select>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>

                          {/* Pagination Footer */}
                          {totalTasks > 0 && (
                            <div style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              padding: '0.75rem 1rem',
                              backgroundColor: 'rgba(15, 23, 42, 0.75)',
                              borderTop: '1px solid var(--border)',
                              fontSize: '0.8125rem',
                              flexWrap: 'wrap',
                              gap: '0.75rem',
                              marginTop: '0.25rem'
                            }}>
                              <div style={{ color: 'var(--text-secondary)' }}>
                                Showing <strong style={{ color: 'var(--text-primary)' }}>{startTaskIndex + 1}</strong> to{' '}
                                <strong style={{ color: 'var(--text-primary)' }}>{endTaskIndex}</strong> of{' '}
                                <strong style={{ color: 'var(--text-primary)' }}>{totalTasks}</strong> tasks
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem', opacity: safeTaskPage <= 1 ? 0.4 : 1 }}
                                  disabled={safeTaskPage <= 1}
                                  onClick={() => setTaskPage(1)}
                                  title="First Page"
                                >
                                  «
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{ padding: '0.25rem 0.65rem', fontSize: '0.75rem', opacity: safeTaskPage <= 1 ? 0.4 : 1 }}
                                  disabled={safeTaskPage <= 1}
                                  onClick={() => setTaskPage(p => Math.max(1, p - 1))}
                                  title="Previous Page"
                                >
                                  ‹ Prev
                                </button>

                                <div style={{ display: 'flex', gap: '0.25rem', margin: '0 0.25rem' }}>
                                  {taskPageNumbers.map((p, idx) => (
                                    typeof p === 'number' ? (
                                      <button
                                        type="button"
                                        key={idx}
                                        className={`btn ${safeTaskPage === p ? 'btn-primary' : 'btn-secondary'}`}
                                        style={{
                                          padding: '0.25rem 0.55rem',
                                          fontSize: '0.75rem',
                                          minWidth: '28px',
                                          fontWeight: safeTaskPage === p ? 700 : 400
                                        }}
                                        onClick={() => setTaskPage(p)}
                                      >
                                        {p}
                                      </button>
                                    ) : (
                                      <span key={idx} style={{ padding: '0.25rem', color: 'var(--text-secondary)' }}>
                                        {p}
                                      </span>
                                    )
                                  ))}
                                </div>

                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{ padding: '0.25rem 0.65rem', fontSize: '0.75rem', opacity: safeTaskPage >= totalTaskPages ? 0.4 : 1 }}
                                  disabled={safeTaskPage >= totalTaskPages}
                                  onClick={() => setTaskPage(p => Math.min(totalTaskPages, p + 1))}
                                  title="Next Page"
                                >
                                  Next ›
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem', opacity: safeTaskPage >= totalTaskPages ? 0.4 : 1 }}
                                  disabled={safeTaskPage >= totalTaskPages}
                                  onClick={() => setTaskPage(totalTaskPages)}
                                  title="Last Page"
                                >
                                  »
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          )}
        </div>
      )}

      {showGenerateModal && (
        <div className="modal-backdrop" onClick={handleCloseModal}>
          <div className="modal" style={{ maxWidth: '640px', width: '100%', maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 600 }}>Generate Blueprint</h2>
              <button
                type="button"
                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '1.25rem', lineHeight: 1 }}
                onClick={handleCloseModal}
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleGenerate}>
              <div className="form-group">
                <label>Source Artifact</label>
                <select
                  className="form-control"
                  value={generateForm.sourceArtifactId}
                  onChange={e => setGenerateForm({ ...generateForm, sourceArtifactId: e.target.value })}
                  required
                >
                  <option value="">Select artifact...</option>
                  {sourceArtifacts.map(a => (
                    <option key={a._id} value={a._id}>{a.originalFilename}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.375rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <label style={{ margin: 0, fontWeight: 600 }}>
                    Reviewed Findings to Include ({generateForm.reviewedFindingIds.length} accepted selected)
                  </label>
                  {findings.some(f => f.reviewStatus !== 'accepted') && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleAcceptAllFindings}
                      disabled={acceptingAll}
                      title="Mark all pending findings as accepted so they can be compiled into the blueprint"
                    >
                      {acceptingAll ? 'Accepting...' : '✓ Accept All Findings'}
                    </button>
                  )}
                </div>
                <div
                  className="checkbox-group"
                  style={{
                    maxHeight: '220px',
                    overflowY: 'auto',
                    border: '1px solid var(--border)',
                    borderRadius: '0.375rem',
                    padding: '0.75rem',
                    backgroundColor: 'var(--bg-primary)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                  }}
                >
                  {findings.length === 0 ? (
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>No findings available.</span>
                  ) : (
                    findings.map(f => {
                      const isAccepted = f.reviewStatus === 'accepted';
                      return (
                        <label
                          key={f.findingId}
                          style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '0.5rem',
                            cursor: isAccepted ? 'pointer' : 'not-allowed',
                            fontSize: '0.8125rem',
                            opacity: isAccepted ? 1 : 0.65
                          }}
                        >
                          <input
                            type="checkbox"
                            disabled={!isAccepted}
                            checked={generateForm.reviewedFindingIds.includes(f.findingId)}
                            onChange={e => {
                              const ids = [...generateForm.reviewedFindingIds];
                              if (e.target.checked) ids.push(f.findingId);
                              else ids.splice(ids.indexOf(f.findingId), 1);
                              setGenerateForm({ ...generateForm, reviewedFindingIds: ids });
                            }}
                            style={{ marginTop: '3px' }}
                          />
                          <span>
                            <code style={{ color: isAccepted ? '#10b981' : '#facc15' }}>[{f.reviewStatus}]</code> <strong>{f.findingId}</strong>: {f.title}
                            {!isAccepted && <span style={{ color: 'var(--text-secondary)', marginLeft: '0.5rem', fontSize: '0.75rem' }}>(must be accepted)</span>}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
              <div className="form-group" style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
                <label style={{ fontSize: '0.875rem', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
                  Preferred Tech Stack <span style={{ fontWeight: 400, color: 'var(--text-secondary)', fontSize: '0.75rem' }}>(Optional — ReForge auto-recommends if omitted)</span>
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', marginTop: '0.375rem' }}>
                  <div>
                    <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Frontend</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. React / Next.js"
                      value={generateForm.targetStack?.frontend || ''}
                      onChange={e => setGenerateForm({
                        ...generateForm,
                        targetStack: { ...generateForm.targetStack, frontend: e.target.value }
                      })}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Backend</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. NestJS / FastAPI"
                      value={generateForm.targetStack?.backend || ''}
                      onChange={e => setGenerateForm({
                        ...generateForm,
                        targetStack: { ...generateForm.targetStack, backend: e.target.value }
                      })}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Database</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. PostgreSQL / MongoDB"
                      value={generateForm.targetStack?.database || ''}
                      onChange={e => setGenerateForm({
                        ...generateForm,
                        targetStack: { ...generateForm.targetStack, database: e.target.value }
                      })}
                    />
                  </div>
                </div>
              </div>
              <div className="form-group" style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
                <label style={{ fontSize: '0.875rem', fontWeight: 600, display: 'block', marginBottom: '0.5rem' }}>
                  Generation Engine
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <label style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.625rem',
                    cursor: 'pointer',
                    fontSize: '0.875rem',
                    padding: '0.625rem 0.75rem',
                    borderRadius: '6px',
                    backgroundColor: generateForm.generationOptions?.enableAI ? 'rgba(168, 85, 247, 0.12)' : 'rgba(255, 255, 255, 0.02)',
                    border: '1px solid ' + (generateForm.generationOptions?.enableAI ? 'rgba(168, 85, 247, 0.4)' : 'var(--border)')
                  }}>
                    <input
                      type="radio"
                      name="genEngine2"
                      style={{ marginTop: '0.2rem' }}
                      checked={generateForm.generationOptions?.enableAI === true}
                      onChange={() => setGenerateForm({
                        ...generateForm,
                        generationOptions: {
                          enableAI: true,
                          deterministic: false,
                          aiProvider: 'external',
                          consent: getAIConsent()
                        }
                      })}
                    />
                    <div>
                      <div style={{ fontWeight: 600, color: '#c084fc', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <span>⚡ AI-Enriched Modernization</span>
                        {capabilities?.aiProvider?.available && (
                          <span style={{ fontSize: '0.75rem', fontWeight: 400, color: 'var(--text-secondary)' }}>
                            ({capabilities.aiProvider.providerName} · {capabilities.aiProvider.model})
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.125rem' }}>
                        Deep AI reasoning: Mermaid topology & state diagrams, PostgreSQL DDLs, gap advisory, and autonomous coding agent instructions.
                      </div>
                    </div>
                  </label>

                  <label style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.625rem',
                    cursor: 'pointer',
                    fontSize: '0.875rem',
                    padding: '0.625rem 0.75rem',
                    borderRadius: '6px',
                    backgroundColor: !generateForm.generationOptions?.enableAI ? 'rgba(100, 116, 139, 0.12)' : 'rgba(255, 255, 255, 0.02)',
                    border: '1px solid ' + (!generateForm.generationOptions?.enableAI ? 'rgba(100, 116, 139, 0.4)' : 'var(--border)')
                  }}>
                    <input
                      type="radio"
                      name="genEngine2"
                      style={{ marginTop: '0.2rem' }}
                      checked={!generateForm.generationOptions?.enableAI}
                      onChange={() => setGenerateForm({
                        ...generateForm,
                        generationOptions: {
                          enableAI: false,
                          deterministic: true
                        }
                      })}
                    />
                    <div>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                        🛡️ Offline Deterministic
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.125rem' }}>
                        Pure rule-based static extraction from AST/binary metadata without external AI calls.
                      </div>
                    </div>
                  </label>
                </div>
              </div>
              {generating && (
                <div style={{ textAlign: 'center', padding: '1.25rem 0' }}>
                  <div className="blob-card">
                    <div className="blob"></div>
                  </div>
                  <div style={{ fontWeight: 600, color: generateForm.generationOptions?.enableAI ? '#c084fc' : '#60a5fa', marginTop: '0.85rem', fontSize: '0.95rem' }}>
                    {generateForm.generationOptions?.enableAI
                      ? '⚡ AI is synthesizing deep architectural blueprint & documents...'
                      : '🛡️ Synthesizing deterministic blueprint & documents...'}
                  </div>
                  <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
                    Generating 20-file blueprint suite with PRD, architecture, schemas, and tasks...
                  </div>
                </div>
              )}
              {error && <div className="alert alert-error" style={{ marginBottom: '1rem' }}>{error}</div>}
              <div className="modal-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.25rem' }}>
                <button type="button" className="btn btn-secondary" onClick={handleCloseModal} disabled={generating}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={generating || !generateForm.sourceArtifactId}>
                  {generating ? 'Generating...' : 'Generate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmationModal
        isOpen={!!confirmDialog?.isOpen}
        title={confirmDialog?.title}
        message={confirmDialog?.message || ''}
        confirmLabel={confirmDialog?.confirmLabel}
        onConfirm={confirmDialog?.onConfirm || (() => {})}
        onCancel={() => setConfirmDialog(null)}
      />
    </div>
  );
};