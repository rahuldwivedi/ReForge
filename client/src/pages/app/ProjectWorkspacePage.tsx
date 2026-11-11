import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useProjects } from '../../context/ProjectContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { ArtifactUploadForm } from '../../components/ArtifactUploadForm.tsx';
import { JobProgressDashboard } from '../../components/JobProgressDashboard.tsx';
import { ConfirmationModal } from '../../components/ConfirmationModal.tsx';

export const ProjectWorkspacePage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const { token } = useAuth();
  const {
    projects,
    selectedProject,
    selectProjectById,
    artifacts,
    setArtifacts,
    jobs,
    setJobs,
    reloadJobs,
    reloadArtifacts,
    updateProject,
    updateProjectVisibility,
    deleteProject,
    blueprintCount,
    loading
  } = useProjects();

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [attestationChecked, setAttestationChecked] = useState(false);
  const [publishSuccessMsg, setPublishSuccessMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState(false);

  // Inline editing state
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [editingDesc, setEditingDesc] = useState(false);
  const [descInput, setDescInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Ensure current project is selected
  useEffect(() => {
    if (projectId) {
      if (!selectedProject || selectedProject._id !== projectId) {
        selectProjectById(projectId);
      }
    }
  }, [projectId, selectedProject, selectProjectById]);

  useEffect(() => {
    if (selectedProject) {
      setNameInput(selectedProject.name);
      setDescInput(selectedProject.description || '');
    }
  }, [selectedProject]);

  const activeProject = projects.find((p) => p._id === projectId) || (selectedProject?._id === projectId ? selectedProject : null);

  if (loading && !activeProject) {
    return (
      <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-secondary)' }}>
        <div style={{ fontSize: '2rem', marginBottom: '0.75rem' }}>⏳</div>
        <div>Loading project workspace...</div>
      </div>
    );
  }

  if (!activeProject) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '3.5rem' }}>
        <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>🔍</div>
        <h3>Project not found</h3>
        <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', marginBottom: '1.5rem' }}>
          This project may have been deleted or you do not have permission to access it.
        </p>
        <Link to="/app/projects" className="btn btn-primary" style={{ textDecoration: 'none' }}>
          Back to Projects
        </Link>
      </div>
    );
  }

  const handleSaveName = async () => {
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setError('Project name cannot be empty');
      return;
    }
    try {
      setError(null);
      await updateProject(activeProject._id, { name: trimmed });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setEditingName(false);
    }
  };

  const handleSaveDesc = async () => {
    const trimmed = descInput.trim();
    try {
      setError(null);
      await updateProject(activeProject._id, { description: trimmed });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setEditingDesc(false);
    }
  };

  const handleToggleVisibility = async () => {
    if (activeProject.visibility !== 'public') {
      if (blueprintCount === 0) {
        setError('A blueprint must be generated before publishing to the Community Showcase. Please generate a blueprint first.');
        return;
      }
      setAttestationChecked(false);
      setShowPublishModal(true);
      return;
    }
    try {
      setError(null);
      await updateProjectVisibility(activeProject._id, 'private');
      setPublishSuccessMsg('Project is now Private and unlisted from the Community Showcase.');
      setTimeout(() => setPublishSuccessMsg(null), 4000);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleConfirmPublish = async () => {
    if (!attestationChecked) return;
    if (blueprintCount === 0) {
      setError('A blueprint must be generated before publishing to the Community Showcase. Please generate a blueprint first.');
      setShowPublishModal(false);
      return;
    }
    try {
      setError(null);
      await updateProjectVisibility(activeProject._id, 'public');
      setShowPublishModal(false);
      setPublishSuccessMsg('🚀 Project successfully published to the Community Showcase!');
      setTimeout(() => setPublishSuccessMsg(null), 6000);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCopyShowcaseLink = () => {
    const url = `${window.location.origin}/#showcase?project=${activeProject._id}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }).catch(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    });
  };

  const confirmDeleteProject = async () => {
    try {
      await deleteProject(activeProject._id);
      navigate('/app/projects');
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div>
      {/* Back and Sub-Navigation bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <Link to="/app/projects" className="btn btn-secondary" style={{ textDecoration: 'none' }}>
          ← Back to Projects
        </Link>

        {/* Quick Nav Tabs to Investigation and Blueprint */}
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <Link
            to={`/app/projects/${activeProject._id}/investigation`}
            className="btn btn-secondary"
            style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <span>🔬</span>
            <span>Investigation & Findings</span>
          </Link>
          <Link
            to={`/app/projects/${activeProject._id}/blueprint`}
            className="btn btn-primary"
            style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <span>📋</span>
            <span>{blueprintCount > 0 ? 'See Blueprint' : 'Generate Blueprint'}</span>
          </Link>
        </div>
      </div>

      {error && (
        <div style={{ padding: '0.75rem 1rem', borderRadius: '6px', backgroundColor: 'rgba(239, 68, 68, 0.15)', border: '1px solid var(--danger)', color: '#fca5a5', marginBottom: '1.5rem', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      {/* Main Workspace Card */}
      <div className="card" style={{ marginBottom: '2rem', padding: '1.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ flex: 1, minWidth: '280px' }}>
            {editingName ? (
              <input
                type="text"
                className="form-control"
                style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.5rem', width: '100%' }}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onBlur={handleSaveName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveName();
                  if (e.key === 'Escape') setEditingName(false);
                }}
                autoFocus
              />
            ) : (
              <h1
                style={{ fontSize: '1.75rem', fontWeight: 800, letterSpacing: '-0.02em', marginBottom: '0.5rem', cursor: 'text' }}
                onDoubleClick={() => setEditingName(true)}
                title="Double click to edit project name"
              >
                {activeProject.name}
              </h1>
            )}

            {editingDesc ? (
              <textarea
                className="form-control"
                rows={2}
                style={{ width: '100%', marginBottom: '1rem' }}
                value={descInput}
                onChange={(e) => setDescInput(e.target.value)}
                onBlur={handleSaveDesc}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setEditingDesc(false);
                }}
                autoFocus
              />
            ) : (
              <p
                style={{ color: 'var(--text-secondary)', marginBottom: '1rem', cursor: 'text' }}
                onDoubleClick={() => setEditingDesc(true)}
                title="Double click to edit description"
              >
                {activeProject.description || <em style={{ color: '#64748b' }}>No description — double-click to add</em>}
              </p>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              className="btn btn-primary"
              onClick={() => setShowUploadModal(true)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <span>📤</span>
              <span>Submit Artifact</span>
            </button>
            <button
              className="btn btn-secondary"
              onClick={handleToggleVisibility}
              disabled={activeProject.visibility !== 'public' && blueprintCount === 0}
              title={activeProject.visibility !== 'public' && blueprintCount === 0 ? 'A blueprint must be generated before publishing to the Community Showcase.' : undefined}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                opacity: activeProject.visibility !== 'public' && blueprintCount === 0 ? 0.5 : 1,
                cursor: activeProject.visibility !== 'public' && blueprintCount === 0 ? 'not-allowed' : 'pointer'
              }}
            >
              <span>{activeProject.visibility === 'public' ? '🔒 Make Private' : '🌐 Publish to Showcase'}</span>
            </button>
            <button
              className="btn btn-danger"
              onClick={() => setProjectToDelete(true)}
            >
              Delete Project
            </button>
          </div>
        </div>

        {publishSuccessMsg && (
          <div style={{ marginTop: '1rem', padding: '0.75rem 1rem', borderRadius: '6px', backgroundColor: 'rgba(34, 197, 94, 0.12)', border: '1px solid var(--success)', color: '#86efac', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>{publishSuccessMsg}</span>
            {activeProject.visibility === 'public' && (
              <button className="btn btn-secondary btn-sm" onClick={handleCopyShowcaseLink}>
                {copiedLink ? '✓ Copied' : '🔗 Copy Showcase Link'}
              </button>
            )}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginTop: '1.25rem', borderTop: '1px solid var(--border)', paddingTop: '1.25rem' }}>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              Intended Use
            </div>
            <div style={{ marginTop: '0.25rem', fontWeight: 600 }}>{activeProject.intendedUse}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              Visibility & Community Showcase
            </div>
            <div style={{ marginTop: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span
                className="badge"
                style={{
                  backgroundColor: activeProject.visibility === 'public' ? 'rgba(34, 197, 94, 0.15)' : 'rgba(100, 116, 139, 0.2)',
                  color: activeProject.visibility === 'public' ? '#22c55e' : 'var(--text-secondary)',
                  border: activeProject.visibility === 'public' ? '1px solid rgba(34, 197, 94, 0.3)' : '1px solid var(--border)',
                  fontWeight: 600
                }}
              >
                {activeProject.visibility === 'public' ? '🌐 Public Showcase' : '🔒 Private Workspace'}
              </span>
              {activeProject.visibility !== 'public' && blueprintCount === 0 && (
                <span style={{ fontSize: '0.75rem', color: '#f59e0b', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                  <span>⚠️</span>
                  <span>Generate a blueprint first to unlock publishing</span>
                </span>
              )}
              {activeProject.visibility === 'public' && (
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={handleCopyShowcaseLink}
                  style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem' }}
                >
                  {copiedLink ? '✓ Copied Link' : '🔗 Copy Public Link'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Artifact Upload Modal */}
      {showUploadModal && token && (
        <div className="modal-backdrop" onClick={() => setShowUploadModal(false)}>
          <div
            className="modal"
            style={{ maxWidth: '640px', width: '100%', maxHeight: '90vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <ArtifactUploadForm
              token={token}
              projectId={activeProject._id}
              onUploadSuccess={(newArt, newJob) => {
                setArtifacts((prev) => [newArt, ...prev]);
                if (newJob) {
                  setJobs((prev) => [newJob, ...prev]);
                }
                setShowUploadModal(false);
              }}
              onCancel={() => setShowUploadModal(false)}
            />
          </div>
        </div>
      )}

      {/* Publish Attestation Modal */}
      {showPublishModal && (
        <div className="modal-backdrop" onClick={() => setShowPublishModal(false)}>
          <div
            className="modal"
            style={{ maxWidth: '560px', width: '100%', padding: '1.75rem' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
              <span style={{ fontSize: '1.8rem' }}>🌐</span>
              <div>
                <h3 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0 }}>
                  Publish to Public Showcase
                </h3>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  {activeProject.name}
                </div>
              </div>
            </div>

            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '1.25rem' }}>
              Publishing makes this project's blueprint, architectural documentation, and export ZIP package accessible to all visitors and coding agents without authentication.
            </p>

            <div style={{ backgroundColor: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.25)', borderRadius: '8px', padding: '1rem', marginBottom: '1.25rem' }}>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem', cursor: 'pointer', fontSize: '0.85rem', lineHeight: 1.4 }}>
                <input
                  type="checkbox"
                  checked={attestationChecked}
                  onChange={(e) => setAttestationChecked(e.target.checked)}
                  style={{ marginTop: '0.2rem' }}
                />
                <span>
                  <strong>Lawful Use & Authorization Attestation:</strong> I confirm that I am the authorized rights holder or have explicit permission to publish this reverse-engineered blueprint for lawful modernization and research.
                </span>
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button className="btn btn-secondary" onClick={() => setShowPublishModal(false)}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                onClick={handleConfirmPublish}
                disabled={!attestationChecked}
              >
                🚀 Publish to Showcase
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmationModal
        isOpen={projectToDelete}
        title="Delete Project & All Data"
        message={`Deleting "${activeProject.name}" will permanently erase this project along with all uploaded artifacts, analysis jobs, findings, evidence, blueprints, and exported packages. This action is permanent and cannot be undone.`}
        confirmLabel="Delete Project"
        requireConfirmationText={`Delete ${activeProject.name}`}
        onConfirm={confirmDeleteProject}
        onCancel={() => setProjectToDelete(false)}
      />

      {/* Jobs & Artifacts Monitor */}
      {token && (
        <JobProgressDashboard
          token={token}
          projectId={activeProject._id}
          artifacts={artifacts}
          jobs={jobs}
          onRefreshJobs={() => reloadJobs(activeProject._id)}
          onRefreshArtifacts={() => reloadArtifacts(activeProject._id)}
        />
      )}
    </div>
  );
};
