import React, { useState, useEffect, useRef } from 'react';
import { api, type Project, type User, type SourceArtifact, type AnalysisJob } from './services/api.ts';
import { ArtifactUploadForm } from './components/ArtifactUploadForm.tsx';
import { JobProgressDashboard } from './components/JobProgressDashboard.tsx';
import { InvestigationDashboard } from './components/InvestigationDashboard.tsx';
import { BlueprintDashboard } from './components/BlueprintDashboard.tsx';
import { NotificationCenter } from './components/NotificationCenter.tsx';
import { ConfirmationModal } from './components/ConfirmationModal.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { CustomSelect, type SelectOption } from './components/CustomSelect.tsx';

const INTENDED_PURPOSE_OPTIONS: SelectOption[] = [
  { value: 'authorized modernization', label: 'Authorized Modernization' },
  { value: 'interoperability', label: 'Interoperability' },
  { value: 'security audit', label: 'Security Audit' },
  { value: 'educational study', label: 'Educational Study' }
];

export function App() {
  const [token, setToken] = useState<string | null>(localStorage.getItem('reforge_token'));
  const [user, setUser] = useState<User | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Auth form states
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [showAuthModal, setShowAuthModal] = useState(false);

  // Create project form states
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectDesc, setNewProjectDesc] = useState('');
  const [newProjectIntent, setNewProjectIntent] = useState('authorized study');

  // Selected project state
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [artifacts, setArtifacts] = useState<SourceArtifact[]>([]);
  const [jobs, setJobs] = useState<AnalysisJob[]>([]);
  const [blueprintCount, setBlueprintCount] = useState(0);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [activeNavTab, setActiveNavTab] = useState<'projects' | 'blueprints' | 'showcase'>('projects');
  const [openBlueprintModal, setOpenBlueprintModal] = useState(false);
  const [investigationVersion, setInvestigationVersion] = useState(0);

  // Project visibility & publishing states
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [attestationChecked, setAttestationChecked] = useState(false);
  const [publishSuccessMsg, setPublishSuccessMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  
  // Project inline editing state
  const [editingProjectName, setEditingProjectName] = useState(false);
  const [projectNameInput, setProjectNameInput] = useState('');
  const [editingProjectDesc, setEditingProjectDesc] = useState(false);
  const [projectDescInput, setProjectDescInput] = useState('');

  useEffect(() => {
    if (token) {
      loadUserData(token);
      loadProjects(token);
    } else {
      setUser(null);
      setProjects([]);
      setArtifacts([]);
      setJobs([]);
      setShowUploadModal(false);
    }
  }, [token]);

  const prevJobsRef = useRef<AnalysisJob[]>([]);

  const hasActiveJobs = jobs.some((j) => j.status === 'running' || j.status === 'queued');

  useEffect(() => {
    setShowUploadModal(false);
    if (token && selectedProject) {
      loadArtifacts(token, selectedProject._id);
      loadJobs(selectedProject._id);
      // Load blueprint count for the selected project
      api.listBlueprints(token, selectedProject._id)
        .then(res => setBlueprintCount(res.blueprints.length))
        .catch(() => setBlueprintCount(0));
      // Fast polling (1000ms) during active analysis, 2500ms when idle
      const pollInterval = hasActiveJobs ? 1000 : 2500;
      const interval = setInterval(() => {
        loadJobs(selectedProject._id);
        api.listBlueprints(token, selectedProject._id)
          .then(res => setBlueprintCount(res.blueprints.length))
          .catch(() => setBlueprintCount(0));
      }, pollInterval);
      return () => clearInterval(interval);
    } else {
      setArtifacts([]);
      setJobs([]);
      setBlueprintCount(0);
      prevJobsRef.current = [];
    }
  }, [token, selectedProject, hasActiveJobs]);

  // When navigating back to projects tab, re-sync blueprint count
  useEffect(() => {
    if (activeNavTab === 'projects' && token && selectedProject) {
      api.listBlueprints(token, selectedProject._id)
        .then(res => setBlueprintCount(res.blueprints.length))
        .catch(() => setBlueprintCount(0));
    }
  }, [activeNavTab, token, selectedProject]);

  // Initialize editing state when selectedProject changes
  useEffect(() => {
    if (selectedProject) {
      setProjectNameInput(selectedProject.name);
      setProjectDescInput(selectedProject.description || '');
    }
  }, [selectedProject]);

  // When analysis jobs transition to completed/failed, auto-refresh artifacts list
  useEffect(() => {
    if (!token || !selectedProject) return;
    const prev = prevJobsRef.current;
    prevJobsRef.current = jobs;

    const hasNewCompletion = jobs.some((j) => {
      if (j.status !== 'completed' && j.status !== 'failed') return false;
      const old = prev.find((p) => p.jobId === j.jobId);
      return !old || old.status === 'running' || old.status === 'queued';
    });

    if (hasNewCompletion && prev.length > 0) {
      loadArtifacts(token, selectedProject._id);
    }
  }, [jobs, token, selectedProject]);

  async function loadJobs(projId: string) {
    if (!token) return;
    try {
      const res = await api.listJobs(token, projId);
      setJobs(res.jobs);
    } catch (err: any) {
      console.warn('Could not poll jobs:', err.message);
    }
  }

  async function handleCancelJob(jobId: string) {
    if (!token || !selectedProject) return;
    try {
      await api.cancelJob(token, selectedProject._id, jobId);
      await loadJobs(selectedProject._id);
    } catch (err: any) {
      console.error('Failed to cancel job:', err.message);
    }
  }

  async function loadUserData(tok: string) {
    try {
      const res = await api.getMe(tok);
      setUser(res.user);
    } catch {
      handleLogout();
    }
  }

  async function loadProjects(tok: string) {
    try {
      setLoading(true);
      const res = await api.listProjects(tok);
      setProjects(res.projects);
      setError(null);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function loadArtifacts(tok: string, projId: string) {
    try {
      const res = await api.listArtifacts(tok, projId);
      setArtifacts(res.artifacts);
    } catch (err: any) {
      console.warn('Could not load artifacts:', err.message);
    }
  }

  function handleLoginSuccess(res: { user: User; token: string }) {
    localStorage.setItem('reforge_token', res.token);
    setToken(res.token);
    setUser(res.user);
    setError(null);
  }

  function handleLogout() {
    localStorage.removeItem('reforge_token');
    setToken(null);
    setUser(null);
    setSelectedProject(null);
    setArtifacts([]);
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      setError(null);
      if (authMode === 'register') {
        const res = await api.register(authEmail, authPassword);
        handleLoginSuccess(res);
      } else {
        const res = await api.login(authEmail, authPassword);
        handleLoginSuccess(res);
      }
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    try {
      setError(null);
      const res = await api.createProject(token, {
        name: newProjectName,
        description: newProjectDesc,
        intendedUse: newProjectIntent
      });
      setShowCreateModal(false);
      setNewProjectName('');
      setNewProjectDesc('');
      setProjects((prev) => [res.project, ...prev]);
    } catch (err: any) {
      setError(err.message);
    }
  }

  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);

  function handleDeleteProject(proj: Project) {
    if (!token) return;
    setProjectToDelete(proj);
  }

  async function confirmDeleteProject() {
    if (!token || !projectToDelete) return;
    const toDelete = projectToDelete;
    setProjectToDelete(null);
    try {
      await api.deleteProject(token, toDelete._id);
      setProjects((prev) => prev.filter((p) => p._id !== toDelete._id));
      if (selectedProject?._id === toDelete._id) {
        setSelectedProject(null);
      }
    } catch (err: any) {
      setError(err.message);
    }
  }

  // Project inline editing handlers
  async function handleSaveProjectName() {
    if (!token || !selectedProject) return;
    const trimmed = projectNameInput.trim();
    if (!trimmed) {
      setError('Project name cannot be empty');
      return;
    }
    try {
      setError(null);
      const res = await api.updateProject(token, selectedProject._id, { name: trimmed });
      setSelectedProject(res.project);
      setProjects((prev) => prev.map((p) => (p._id === res.project._id ? res.project : p)));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setEditingProjectName(false);
    }
  }

  function cancelEditProjectName() {
    if (selectedProject) {
      setProjectNameInput(selectedProject.name);
    }
    setEditingProjectName(false);
  }

  async function handleSaveProjectDescription() {
    if (!token || !selectedProject) return;
    const trimmed = projectDescInput.trim();
    try {
      setError(null);
      const res = await api.updateProject(token, selectedProject._id, { description: trimmed });
      setSelectedProject(res.project);
      setProjects((prev) => prev.map((p) => (p._id === res.project._id ? res.project : p)));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setEditingProjectDesc(false);
    }
  }

  function cancelEditProjectDescription() {
    if (selectedProject) {
      setProjectDescInput(selectedProject.description || '');
    }
    setEditingProjectDesc(false);
  }

  // Publishing & Visibility Workflow Handlers
  async function handleToggleVisibility() {
    if (!token || !selectedProject) return;

    if (selectedProject.visibility !== 'public') {
      if (blueprintCount === 0) {
        setError('A blueprint must be generated before publishing to the Community Showcase. Please generate a blueprint first.');
        return;
      }
      setAttestationChecked(false);
      setShowPublishModal(true);
      return;
    }

    // Toggle from public to private
    try {
      setError(null);
      const res = await api.updateProjectVisibility(token, selectedProject._id, 'private');
      setSelectedProject(res.project);
      setProjects((prev) => prev.map((p) => (p._id === res.project._id ? res.project : p)));
      setPublishSuccessMsg('Project is now Private and unlisted from the Community Showcase.');
      setTimeout(() => setPublishSuccessMsg(null), 4000);
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleConfirmPublish() {
    if (!token || !selectedProject || !attestationChecked) return;
    if (blueprintCount === 0) {
      setError('A blueprint must be generated before publishing to the Community Showcase. Please generate a blueprint first.');
      setShowPublishModal(false);
      return;
    }
    try {
      setError(null);
      const res = await api.updateProjectVisibility(token, selectedProject._id, 'public');
      setSelectedProject(res.project);
      setProjects((prev) => prev.map((p) => (p._id === res.project._id ? res.project : p)));
      setShowPublishModal(false);
      setPublishSuccessMsg('🚀 Project successfully published to the Community Showcase!');
      setTimeout(() => setPublishSuccessMsg(null), 6000);
    } catch (err: any) {
      setError(err.message);
    }
  }

  function handleCopyShowcaseLink() {
    if (!selectedProject) return;
    const url = `${window.location.origin}/#showcase?project=${selectedProject._id}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }).catch(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    });
  }

  return (
    <div>
      <header className="header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '2rem' }}>
          <div
            className="logo"
            onClick={() => {
              setSelectedProject(null);
              setActiveNavTab('projects');
            }}
            style={{ cursor: 'pointer' }}
          >
            <img src="/reforge-logo.svg" alt="ReForge Logo" style={{ width: '28px', height: '28px', borderRadius: '6px' }} />
            <span>ReForge</span>
          </div>

          {user && (
            <nav style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
              <button
                type="button"
                className={`nav-tab ${activeNavTab === 'projects' ? 'active' : ''}`}
                onClick={() => setActiveNavTab('projects')}
              >
                Projects
              </button>
              <button
                type="button"
                className={`nav-tab ${activeNavTab === 'blueprints' ? 'active' : ''}`}
                onClick={() => {
                  setOpenBlueprintModal(false);
                  if (!selectedProject && projects.length > 0) {
                    setSelectedProject(projects[0]);
                  }
                  setActiveNavTab('blueprints');
                }}
              >
                Blueprints
              </button>
              <button
                type="button"
                className={`nav-tab ${activeNavTab === 'showcase' ? 'active' : ''}`}
                onClick={() => setActiveNavTab('showcase')}
              >
                🌐 Showcase
              </button>
            </nav>
          )}
        </div>
        <div>
          {user ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <NotificationCenter jobs={jobs} artifacts={artifacts} onCancelJob={handleCancelJob} />
              <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                {user.email}
              </span>
              <button className="btn btn-secondary" onClick={handleLogout}>
                Sign Out
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <button
                className="btn btn-primary"
                onClick={() => setShowAuthModal(true)}
              >
                Sign In / Register
              </button>
            </div>
          )}
        </div>
      </header>

      <main className={!user && !showAuthModal ? '' : 'container'}>
        {error && (
          <div className="card" style={{ backgroundColor: 'rgba(239, 68, 68, 0.1)', borderColor: 'var(--danger)', color: '#fca5a5' }}>
            {error}
          </div>
        )}

        {!user ? (
          showAuthModal ? (
            <div className="container" style={{ padding: '2rem 1rem' }}>
              <button
                className="btn btn-secondary"
                style={{ marginBottom: '1.5rem' }}
                onClick={() => setShowAuthModal(false)}
              >
                ← Back to Showcase & Landing Page
              </button>
              <div className="card" style={{ maxWidth: '420px', margin: '2rem auto' }}>
                <div style={{ textAlign: 'center', marginBottom: '1.25rem' }}>
                  <img
                    src="/reforge-icon.png"
                    alt="ReForge Logo"
                    style={{
                      width: '64px',
                      height: '64px',
                      borderRadius: '14px',
                      margin: '0 auto',
                      display: 'block',
                      boxShadow: '0 8px 24px rgba(6, 182, 212, 0.25)'
                    }}
                  />
                </div>
                <h2 style={{ marginBottom: '1.5rem', textAlign: 'center' }}>
                  {authMode === 'login' ? 'Sign In to ReForge' : 'Create an Account'}
                </h2>
                <form onSubmit={handleAuthSubmit}>
                  <div className="form-group">
                    <label>Email Address</label>
                    <input
                      type="email"
                      className="form-control"
                      required
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label>Password</label>
                    <input
                      type="password"
                      className="form-control"
                      required
                      minLength={6}
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '0.5rem' }}>
                    {authMode === 'login' ? 'Sign In' : 'Register'}
                  </button>
                </form>
                <div style={{ marginTop: '1rem', textAlign: 'center', fontSize: '0.875rem' }}>
                  {authMode === 'login' ? (
                    <span>
                      Don't have an account?{' '}
                      <button
                        style={{ background: 'none', border: 'none', color: 'var(--accent)', cursor: 'pointer' }}
                        onClick={() => setAuthMode('register')}
                      >
                        Register
                      </button>
                    </span>
                  ) : (
                    <span>
                      Already have an account?{' '}
                      <button
                        style={{ background: 'none', border: 'none', color: 'var(--accent)', cursor: 'pointer' }}
                        onClick={() => setAuthMode('login')}
                      >
                        Sign In
                      </button>
                    </span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <LandingPage
              onLaunchConsole={() => setShowAuthModal(true)}
              onSignIn={() => {
                setAuthMode('login');
                setShowAuthModal(true);
              }}
              isAuthenticated={false}
            />
          )
        ) : activeNavTab === 'showcase' ? (
          <LandingPage
            onLaunchConsole={() => setActiveNavTab('projects')}
            isAuthenticated={true}
          />
        ) : activeNavTab === 'blueprints' ? (
          selectedProject ? (
            <div>
              {projects.length > 1 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
                  <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Current Project:</span>
                  <select
                    className="form-control"
                    style={{ width: 'auto', minWidth: '220px' }}
                    value={selectedProject._id}
                    onChange={(e) => {
                      const p = projects.find((proj) => proj._id === e.target.value);
                      if (p) setSelectedProject(p);
                    }}
                  >
                    {projects.map((p) => (
                      <option key={p._id} value={p._id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <BlueprintDashboard
                key={selectedProject._id}
                projectId={selectedProject._id}
                projectName={selectedProject.name}
                token={token!}
                initialShowGenerateModal={openBlueprintModal}
                onCloseGenerateModal={() => setOpenBlueprintModal(false)}
                onBlueprintsChange={(count) => setBlueprintCount(count)}
                onOpenUpload={() => {
                  setOpenBlueprintModal(false);
                  setActiveNavTab('projects');
                  setShowUploadModal(true);
                }}
                onBack={() => {
                  setOpenBlueprintModal(false);
                  setActiveNavTab('projects');
                }}
              />
            </div>
          ) : (
            <div className="card" style={{ textAlign: 'center', padding: '3.5rem 1rem' }}>
              <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>📐</div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 600 }}>No Project Selected</h3>
              <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', marginBottom: '1.5rem', maxWidth: '420px', margin: '0.5rem auto 1.5rem auto' }}>
                Select a project from the Projects tab to inspect and generate its development blueprints and implementation trackers.
              </p>
              <button className="btn btn-primary" onClick={() => setActiveNavTab('projects')}>
                Go to Projects
              </button>
            </div>
          )
        ) : selectedProject ? (
          <div>
            <button className="btn btn-secondary" style={{ marginBottom: '1.5rem' }} onClick={() => setSelectedProject(null)}>
              ← Back to Projects
            </button>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  {editingProjectName ? (
                    <input
                      type="text"
                      className="form-control"
                      style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.5rem', background: 'transparent', border: '2px solid var(--primary)', borderRadius: '4px', padding: '0.25rem 0.5rem', color: 'var(--text-primary)', width: '100%', maxWidth: '100%' }}
                      value={projectNameInput}
                      onChange={(e) => setProjectNameInput(e.target.value)}
                      onBlur={handleSaveProjectName}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleSaveProjectName(); if (e.key === 'Escape') cancelEditProjectName(); }}
                      autoFocus
                    />
                  ) : (
                    <h1
                      style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.5rem', cursor: 'text', pointerEvents: 'auto', userSelect: 'none' }}
                      onDoubleClick={(e) => { e.stopPropagation(); setProjectNameInput(selectedProject.name); setEditingProjectName(true); }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {selectedProject.name}
                    </h1>
                  )}
                  {editingProjectDesc ? (
                    <textarea
                      className="form-control"
                      style={{ minHeight: '60px', fontSize: '0.9375rem', color: 'var(--text-primary)', background: 'var(--bg-primary)', border: '2px solid var(--primary)', borderRadius: '4px', padding: '0.5rem', width: '100%', resize: 'vertical', marginBottom: '1rem' }}
                      value={projectDescInput}
                      onChange={(e) => setProjectDescInput(e.target.value)}
                      onBlur={handleSaveProjectDescription}
                      onKeyDown={(e) => { if (e.key === 'Escape') cancelEditProjectDescription(); }}
                      autoFocus
                    />
                  ) : (
                    <p
                      style={{ color: 'var(--text-secondary)', marginBottom: '1rem', cursor: 'text', minHeight: '1.5em', pointerEvents: 'auto', userSelect: 'none' }}
                      onDoubleClick={(e) => { e.stopPropagation(); setProjectDescInput(selectedProject.description || ''); setEditingProjectDesc(true); }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {selectedProject.description || <em style={{ color: 'var(--text-muted)' }}>No description — double-click to add</em>}
                    </p>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    className="btn"
                    onClick={() => setShowUploadModal(true)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.375rem' }}
                  >
                    <span>📤</span> Submit Artifact
                  </button>
                  <button
                    className={selectedProject.visibility === 'public' ? 'btn btn-secondary' : 'btn btn-primary'}
                    onClick={handleToggleVisibility}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.375rem' }}
                  >
                    <span>{selectedProject.visibility === 'public' ? '🔒 Make Private' : '🌐 Publish to Showcase'}</span>
                  </button>
                  <button className="btn btn-danger" onClick={() => handleDeleteProject(selectedProject)}>
                    Delete Project
                  </button>
                </div>
              </div>

              {publishSuccessMsg && (
                <div style={{ marginTop: '1rem', padding: '0.75rem 1rem', borderRadius: '6px', backgroundColor: 'rgba(34, 197, 94, 0.12)', border: '1px solid var(--success)', color: '#86efac', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>{publishSuccessMsg}</span>
                  {selectedProject.visibility === 'public' && (
                    <button className="btn btn-secondary btn-sm" onClick={handleCopyShowcaseLink}>
                      {copiedLink ? '✓ Copied' : '🔗 Copy Showcase Link'}
                    </button>
                  )}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginTop: '1rem', borderTop: '1px solid var(--border)', paddingTop: '1rem' }}>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                    Intended Use
                  </div>
                  <div style={{ marginTop: '0.25rem' }}>{selectedProject.intendedUse}</div>
                </div>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                    Visibility & Community Showcase
                  </div>
                  <div style={{ marginTop: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span
                      className="badge"
                      style={{
                        backgroundColor: selectedProject.visibility === 'public' ? 'rgba(34, 197, 94, 0.15)' : 'rgba(100, 116, 139, 0.2)',
                        color: selectedProject.visibility === 'public' ? '#22c55e' : 'var(--text-secondary)',
                        border: selectedProject.visibility === 'public' ? '1px solid rgba(34, 197, 94, 0.3)' : '1px solid var(--border)',
                        fontWeight: 600
                      }}
                    >
                      {selectedProject.visibility === 'public' ? '🌐 Public Showcase' : '🔒 Private Workspace'}
                    </span>
                    {selectedProject.visibility === 'public' && (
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
                        {selectedProject.name}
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

            {showUploadModal && (
              <div className="modal-backdrop" onClick={() => setShowUploadModal(false)}>
                <div
                  className="modal"
                  style={{ maxWidth: '640px', width: '100%', maxHeight: '90vh', overflowY: 'auto' }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <ArtifactUploadForm
                    token={token!}
                    projectId={selectedProject._id}
                    onUploadSuccess={(newArt, newJob) => {
                      setArtifacts((prev) => [newArt, ...prev]);
                      if (newJob) {
                        setJobs((prev) => [newJob, ...prev]);
                      }
                      setShowUploadModal(false);
                      loadJobs(selectedProject._id);
                    }}
                    onCancel={() => setShowUploadModal(false)}
                  />
                </div>
              </div>
            )}

            <JobProgressDashboard
              token={token!}
              projectId={selectedProject._id}
              artifacts={artifacts}
              jobs={jobs}
              onRefreshJobs={() => loadJobs(selectedProject._id)}
              onRefreshArtifacts={() => loadArtifacts(token!, selectedProject._id)}
              onArtifactDeleted={() => setInvestigationVersion((v) => v + 1)}
            />

            <InvestigationDashboard
              key={`${selectedProject._id}-${investigationVersion}`}
              token={token!}
              projectId={selectedProject._id}
              projectVisibility={selectedProject.visibility}
              onToggleVisibility={handleToggleVisibility}
              jobs={jobs}
              onGenerateBlueprint={() => {
                if (blueprintCount > 0) {
                  setActiveNavTab('blueprints');
                } else if (artifacts.length === 0) {
                  setShowUploadModal(true);
                } else {
                  setOpenBlueprintModal(true);
                  setActiveNavTab('blueprints');
                }
              }}
              blueprintCount={blueprintCount}
            />
          </div>
        ) : (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <div>
                <h1 style={{ fontSize: '1.75rem', fontWeight: 700 }}>Projects</h1>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                  Your private reverse-engineering investigations and development blueprints.
                </p>
              </div>
              <button className="btn" onClick={() => setShowCreateModal(true)}>
                + New Project
              </button>
            </div>

            {loading ? (
              <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)' }}>
                Loading projects...
              </div>
            ) : projects.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
                <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>📂</div>
                <h3>No projects yet</h3>
                <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', marginBottom: '1.5rem' }}>
                  Create your first project to get started with software analysis.
                </p>
                <button className="btn" onClick={() => setShowCreateModal(true)}>
                  Create Project
                </button>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '1rem' }}>
                {projects.map((p) => (
                  <div key={p._id} className="card" style={{ cursor: 'pointer' }} onClick={() => setSelectedProject(p)}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                      <h3 style={{ fontSize: '1.125rem', fontWeight: 600 }}>{p.name}</h3>
                      <span className="badge badge-success">{p.visibility}</span>
                    </div>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: '1rem', minHeight: '2.5rem' }}>
                      {p.description || 'No description provided.'}
                    </p>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between' }}>
                      <span>{p.targetStack?.frontend ? `${p.targetStack.frontend} / ${p.targetStack.backend}` : 'Stack: Recommended in Blueprint'}</span>
                      <span>{new Date(p.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {showCreateModal && (
          <div className="modal-backdrop" onClick={() => setShowCreateModal(false)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 600 }}>Create New Project</h2>
                <button
                  type="button"
                  style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '1.25rem', lineHeight: 1 }}
                  onClick={() => setShowCreateModal(false)}
                >
                  ✕
                </button>
              </div>
              <form onSubmit={handleCreateProject}>
                <div className="form-group">
                  <label>Project Name</label>
                  <input
                    type="text"
                    className="form-control"
                    required
                    placeholder="e.g. Modernized Inventory Desktop"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label>Description</label>
                  <textarea
                    className="form-control"
                    rows={3}
                    placeholder="Brief description of application and modernization goal..."
                    value={newProjectDesc}
                    onChange={(e) => setNewProjectDesc(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label>Intended Analysis Purpose</label>
                  <CustomSelect
                    value={newProjectIntent}
                    onChange={setNewProjectIntent}
                    options={INTENDED_PURPOSE_OPTIONS}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1.5rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowCreateModal(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn">
                    Create Project
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        <ConfirmationModal
          isOpen={!!projectToDelete}
          title="Delete Project & All Data"
          message={
            projectToDelete
              ? `Deleting "${projectToDelete.name}" will permanently erase this project along with all uploaded artifacts, analysis jobs, findings, evidence, blueprints, and exported packages. This action is permanent and cannot be undone.`
              : ''
          }
          confirmLabel="Delete Project"
          requireConfirmationText={projectToDelete ? `Delete ${projectToDelete.name}` : undefined}
          onConfirm={confirmDeleteProject}
          onCancel={() => setProjectToDelete(null)}
        />
      </main>
    </div>
  );
}
