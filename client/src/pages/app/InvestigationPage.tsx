import React, { useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useProjects } from '../../context/ProjectContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { InvestigationDashboard } from '../../components/InvestigationDashboard.tsx';

export const InvestigationPage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const { token } = useAuth();
  const {
    projects,
    selectedProject,
    selectProjectById,
    jobs,
    updateProjectVisibility,
    blueprintCount,
    artifacts,
    loading
  } = useProjects();

  useEffect(() => {
    if (projectId) {
      if (!selectedProject || selectedProject._id !== projectId) {
        selectProjectById(projectId);
      }
    }
  }, [projectId, selectedProject, selectProjectById]);

  const activeProject = projects.find((p) => p._id === projectId) || (selectedProject?._id === projectId ? selectedProject : null);

  if (loading && !activeProject) {
    return (
      <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-secondary)' }}>
        <div style={{ fontSize: '2rem', marginBottom: '0.75rem' }}>⏳</div>
        <div>Loading investigation findings...</div>
      </div>
    );
  }

  if (!activeProject || !token) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '3.5rem' }}>
        <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>🔍</div>
        <h3>Project not found</h3>
        <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', marginBottom: '1.5rem' }}>
          Please select a valid project to inspect its findings.
        </p>
        <Link to="/app/projects" className="btn btn-primary" style={{ textDecoration: 'none' }}>
          Back to Projects
        </Link>
      </div>
    );
  }

  const handleToggleVisibility = async () => {
    if (activeProject.visibility !== 'public' && blueprintCount === 0) {
      return;
    }
    const nextVis = activeProject.visibility === 'public' ? 'private' : 'public';
    await updateProjectVisibility(activeProject._id, nextVis);
  };

  const handleGenerateBlueprint = () => {
    if (artifacts.length === 0) {
      // If no artifacts, navigate to workspace to upload
      navigate(`/app/projects/${activeProject._id}`);
    } else {
      navigate(`/app/projects/${activeProject._id}/blueprint?generate=true`);
    }
  };

  return (
    <div>
      {/* Top Navigation Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Link to={`/app/projects/${activeProject._id}`} className="btn btn-secondary" style={{ textDecoration: 'none' }}>
            ← Back to Workspace
          </Link>
          <span style={{ fontSize: '1.25rem', fontWeight: 700, color: '#f8fafc' }}>
            {activeProject.name}
          </span>
        </div>

        <button
          className="btn btn-primary"
          onClick={handleGenerateBlueprint}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
        >
          <span>📋</span>
          <span>{blueprintCount > 0 ? 'See Blueprint' : 'Generate Blueprint'}</span>
        </button>
      </div>

      <InvestigationDashboard
        key={activeProject._id}
        token={token}
        projectId={activeProject._id}
        projectVisibility={activeProject.visibility}
        onToggleVisibility={handleToggleVisibility}
        jobs={jobs}
        onGenerateBlueprint={handleGenerateBlueprint}
        blueprintCount={blueprintCount}
        artifacts={artifacts}
      />
    </div>
  );
};
