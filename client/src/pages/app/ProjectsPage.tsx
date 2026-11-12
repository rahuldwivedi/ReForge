import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useProjects } from '../../context/ProjectContext.tsx';
import { ConfirmationModal } from '../../components/ConfirmationModal.tsx';
import { CustomSelect, type SelectOption } from '../../components/CustomSelect.tsx';
import type { Project } from '../../services/api.ts';

const INTENDED_PURPOSE_OPTIONS: SelectOption[] = [
  { value: 'authorized modernization', label: 'Authorized Modernization' },
  { value: 'interoperability', label: 'Interoperability' },
  { value: 'security audit', label: 'Security Audit' },
  { value: 'educational study', label: 'Educational Study' }
];

export const ProjectsPage: React.FC = () => {
  const { projects, loading, createProject, deleteProject, setSelectedProject } = useProjects();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'public' | 'private'>('all');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectDesc, setNewProjectDesc] = useState('');
  const [newProjectIntent, setNewProjectIntent] = useState('authorized modernization');
  const [creating, setCreating] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const proj = await createProject({
        name: newProjectName,
        description: newProjectDesc,
        intendedUse: newProjectIntent
      });
      setShowCreateModal(false);
      setNewProjectName('');
      setNewProjectDesc('');
      setSelectedProject(proj);
      navigate(`/app/projects/${proj._id}`);
    } catch (err: any) {
      setError(err.message || 'Failed to create project');
    } finally {
      setCreating(false);
    }
  };

  const confirmDelete = async () => {
    if (!projectToDelete) return;
    try {
      await deleteProject(projectToDelete._id);
      setProjectToDelete(null);
    } catch (err: any) {
      setError(err.message || 'Failed to delete project');
    }
  };

  const filteredProjects = projects.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.description && p.description.toLowerCase().includes(search.toLowerCase()));
    const matchesVisibility =
      visibilityFilter === 'all' ||
      (visibilityFilter === 'public' && p.visibility === 'public') ||
      (visibilityFilter === 'private' && p.visibility !== 'public');
    return matchesSearch && matchesVisibility;
  });

  return (
    <div>
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.875rem', fontWeight: 800, letterSpacing: '-0.025em', margin: 0 }}>
            Projects Catalog
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.25rem' }}>
            Your private reverse-engineering investigations and generated modern architectures.
          </p>
        </div>

        <button
          className="btn btn-primary"
          onClick={() => setShowCreateModal(true)}
          style={{ padding: '0.55rem 1.25rem' }}
        >
          + New Project
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', marginBottom: '2rem', alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: '260px' }}>
          <input
            type="text"
            className="form-control"
            placeholder="Search projects by name or description..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ padding: '0.6rem 1rem' }}
          />
        </div>

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            className={`btn ${visibilityFilter === 'all' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setVisibilityFilter('all')}
            style={{ padding: '0.45rem 0.85rem', fontSize: '0.8rem' }}
          >
            All ({projects.length})
          </button>
          <button
            className={`btn ${visibilityFilter === 'private' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setVisibilityFilter('private')}
            style={{ padding: '0.45rem 0.85rem', fontSize: '0.8rem' }}
          >
            🔒 Private ({projects.filter((p) => p.visibility !== 'public').length})
          </button>
          <button
            className={`btn ${visibilityFilter === 'public' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setVisibilityFilter('public')}
            style={{ padding: '0.45rem 0.85rem', fontSize: '0.8rem' }}
          >
            🌐 Public ({projects.filter((p) => p.visibility === 'public').length})
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '0.75rem 1rem', borderRadius: '6px', backgroundColor: 'rgba(239, 68, 68, 0.15)', border: '1px solid var(--danger)', color: '#fca5a5', marginBottom: '1.5rem', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      {/* Projects Grid */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-secondary)' }}>
          Loading projects...
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '3.5rem', backgroundColor: 'var(--bg-secondary)' }}>
          <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>📂</div>
          <h3 style={{ fontSize: '1.2rem', fontWeight: 600 }}>No projects found</h3>
          <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', marginBottom: '1.5rem', maxWidth: '400px', margin: '0.5rem auto 1.5rem auto' }}>
            {search ? 'No projects match your search query.' : 'Create your first project to get started.'}
          </p>
          <button className="btn btn-primary" onClick={() => setShowCreateModal(true)}>
            + Create Project
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '1.25rem' }}>
          {filteredProjects.map((p) => (
            <div
              key={p._id}
              className="card"
              style={{
                cursor: 'pointer',
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                transition: 'border-color 0.15s ease'
              }}
              onClick={() => {
                setSelectedProject(p);
                navigate(`/app/projects/${p._id}`);
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 600, margin: 0 }}>{p.name}</h3>
                <span
                  className="badge"
                  style={{
                    backgroundColor: p.visibility === 'public' ? 'rgba(34, 197, 94, 0.15)' : 'rgba(100, 116, 139, 0.2)',
                    color: p.visibility === 'public' ? '#22c55e' : '#94a3b8',
                    fontSize: '0.7rem'
                  }}
                >
                  {p.visibility === 'public' ? '🌐 Public' : '🔒 Private'}
                </span>
              </div>

              <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', lineHeight: 1.5, marginBottom: '1.25rem', flex: 1 }}>
                {p.description || <span style={{ fontStyle: 'italic', color: '#64748b' }}>No description provided.</span>}
              </p>

              <div style={{ borderTop: '1px solid rgba(255, 255, 255, 0.06)', paddingTop: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: '#64748b' }}>
                <span>{p.intendedUse}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <span>{new Date(p.createdAt).toLocaleDateString()}</span>
                  <button
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#f87171',
                      cursor: 'pointer',
                      fontSize: '0.8rem',
                      padding: '0.2rem 0.4rem',
                      borderRadius: '4px'
                    }}
                    title="Delete project"
                    onClick={(e) => {
                      e.stopPropagation();
                      setProjectToDelete(p);
                    }}
                  >
                    🗑️
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Project Modal */}
      {showCreateModal && (
        <div className="modal-backdrop" onClick={() => setShowCreateModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px', width: '100%', padding: '1.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0 }}>Create New Project</h2>
              <button
                type="button"
                style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: '1.25rem', cursor: 'pointer' }}
                onClick={() => setShowCreateModal(false)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreate}>
              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Project Name
                </label>
                <input
                  type="text"
                  className="form-control"
                  required
                  placeholder="e.g. Modernized Inventory Desktop"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Description
                </label>
                <textarea
                  className="form-control"
                  rows={3}
                  placeholder="Brief description of application and modernization goal..."
                  value={newProjectDesc}
                  onChange={(e) => setNewProjectDesc(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Intended Analysis Purpose
                </label>
                <CustomSelect
                  id="intended-purpose"
                  value={newProjectIntent}
                  onChange={setNewProjectIntent}
                  options={INTENDED_PURPOSE_OPTIONS}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowCreateModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={creating}>
                  {creating ? 'Creating...' : 'Create Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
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
        onConfirm={confirmDelete}
        onCancel={() => setProjectToDelete(null)}
      />
    </div>
  );
};
