import React, { useState, useEffect } from 'react';
import { api, BlueprintSummary, BlueprintDetail, BlueprintValidation, GenerateBlueprintDto } from '../services/api';

interface BlueprintDashboardProps {
  projectId: string;
  token: string;
  onBack: () => void;
}

export const BlueprintDashboard: React.FC<BlueprintDashboardProps> = ({ projectId, token, onBack }) => {
  const [blueprints, setBlueprints] = useState<BlueprintSummary[]>([]);
  const [selectedBlueprint, setSelectedBlueprint] = useState<BlueprintDetail | null>(null);
  const [selectedDocument, setSelectedDocument] = useState<{ path: string; content: string } | null>(null);
  const [validation, setValidation] = useState<BlueprintValidation | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generateForm, setGenerateForm] = useState<GenerateBlueprintDto>({
    sourceArtifactId: '',
    reviewedFindingIds: [],
    generationOptions: { deterministic: true }
  });
  const [sourceArtifacts, setSourceArtifacts] = useState<Array<{ _id: string; originalFilename: string }>>([]);
  const [findings, setFindings] = useState<Array<{ findingId: string; title: string; reviewStatus: string }>>([]);
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadBlueprints();
    loadSourceArtifacts();
    loadFindings();
  }, [projectId, token]);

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
    } catch (err) {
      // Ignore
    }
  };

  const loadFindings = async () => {
    try {
      const res = await api.listFindings(token, projectId);
      setFindings(res.findings);
    } catch (err) {
      // Ignore
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setError(null);
    try {
      await api.generateBlueprint(token, projectId, generateForm);
      setGenerating(false);
      setShowGenerateModal(false);
      setGenerateForm({ sourceArtifactId: '', reviewedFindingIds: [], generationOptions: { deterministic: true } });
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
    } catch (err) {
      setError('Failed to load blueprint details');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectDocument = async (docPath: string) => {
    if (!selectedBlueprint) return;
    try {
      const res = await api.getBlueprintDocument(token, projectId, selectedBlueprint.blueprintId, docPath);
      setSelectedDocument({ path: docPath, content: res.content });
    } catch (err) {
      setError('Failed to load document');
    }
  };

  const handleDeleteBlueprint = async (bpId: string) => {
    if (!window.confirm('Are you sure you want to delete this blueprint?')) return;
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
  };

  const renderMarkdown = (content: string) => {
    // Simple markdown rendering for preview
    return content
      .split('\n')
      .map(line => {
        if (line.startsWith('# ')) return <h1 key={line}>{line.slice(2)}</h1>;
        if (line.startsWith('## ')) return <h2 key={line}>{line.slice(3)}</h2>;
        if (line.startsWith('### ')) return <h3 key={line}>{line.slice(4)}</h3>;
        if (line.startsWith('- ')) return <li key={line}>{line.slice(2)}</li>;
        if (line.startsWith('  - ')) return <li key={line} style={{ marginLeft: '20px' }}>{line.slice(4)}</li>;
        if (line.trim() === '') return <br key={line} />;
        return <p key={line}>{line}</p>;
      });
  };

  if (!selectedBlueprint) {
    return (
      <div className="blueprint-dashboard">
        <div className="dashboard-header">
          <button onClick={onBack} className="btn-back">← Back to Project</button>
          <h1>Development Blueprints</h1>
        </div>

        <div className="dashboard-toolbar">
          <button onClick={() => setShowGenerateModal(true)} className="btn-primary" disabled={generating}>
            {generating ? 'Generating...' : 'Generate Blueprint'}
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
                      <button onClick={(e) => { e.stopPropagation(); handleDeleteBlueprint(bp.blueprintId); }} className="btn-danger btn-sm">Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {showGenerateModal && (
          <div className="modal-overlay" onClick={() => setShowGenerateModal(false)}>
            <div className="modal" onClick={e => e.stopPropagation()}>
              <h2>Generate Blueprint</h2>
              <form onSubmit={handleGenerate}>
                <div className="form-group">
                  <label>Source Artifact</label>
                  <select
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
                  <label>Reviewed Findings to Include</label>
                  <div className="checkbox-group">
                    {findings.map(f => (
                      <label key={f.findingId}>
                        <input
                          type="checkbox"
                          checked={generateForm.reviewedFindingIds.includes(f.findingId)}
                          onChange={e => {
                            const ids = [...generateForm.reviewedFindingIds];
                            if (e.target.checked) ids.push(f.findingId);
                            else ids.splice(ids.indexOf(f.findingId), 1);
                            setGenerateForm({ ...generateForm, reviewedFindingIds: ids });
                          }}
                        />
                        <span>[{f.reviewStatus}] {f.findingId}: {f.title}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="form-group">
                  <label>
                    <input
                      type="checkbox"
                      checked={generateForm.generationOptions?.deterministic}
                      onChange={e => setGenerateForm({ ...generateForm, generationOptions: { ...generateForm.generationOptions, deterministic: e.target.checked } })}
                    />
                    Deterministic generation (no AI)
                  </label>
                </div>
                <div className="modal-actions">
                  <button type="button" className="btn-secondary" onClick={() => setShowGenerateModal(false)}>Cancel</button>
                  <button type="submit" className="btn-primary" disabled={generating || !generateForm.sourceArtifactId}>
                    {generating ? 'Generating...' : 'Generate'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="blueprint-dashboard">
      <div className="dashboard-header">
        <button onClick={() => setSelectedBlueprint(null)} className="btn-back">← Back to Blueprints</button>
        <h1>{selectedBlueprint.project.name}</h1>
        <div className="blueprint-meta">
          <span className={`status-badge status-${selectedBlueprint.status}`}>{selectedBlueprint.status}</span>
          <span className={`quality-badge quality-${selectedBlueprint.quality.status}`}>{selectedBlueprint.quality.status}</span>
          <span>Revision {selectedBlueprint.revision}</span>
        </div>
      </div>

      <div className="dashboard-toolbar">
        <button onClick={() => handleSelectBlueprint({ blueprintId: selectedBlueprint.blueprintId, revision: selectedBlueprint.revision, status: selectedBlueprint.status, schemaVersion: selectedBlueprint.schemaVersion, quality: selectedBlueprint.quality, generatedAt: selectedBlueprint.generation?.generatedAt, createdAt: '' })} className="btn-secondary">
          Refresh
        </button>
        <button onClick={() => setSelectedBlueprint(null)} className="btn-secondary">Close</button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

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
                  {group.docs.map(doc => (
                    <li key={doc}>
                      <button
                        className={`doc-link ${selectedDocument?.path === `${group.section}/${doc}` ? 'active' : ''}`}
                        onClick={() => handleSelectDocument(`${group.section}/${doc}`)}
                      >
                        {doc}
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </aside>

        <main className="document-content">
          {loading ? (
            <div className="loading">Loading document...</div>
          ) : selectedDocument ? (
            <article className="markdown-content">
              {renderMarkdown(selectedDocument.content)}
            </article>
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
    </div>
  );
};