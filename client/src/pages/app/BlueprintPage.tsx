import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useProjects } from '../../context/ProjectContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { BlueprintDashboard } from '../../components/BlueprintDashboard.tsx';

export const BlueprintPage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { token } = useAuth();
  const {
    projects,
    selectedProject,
    selectProjectById,
    setBlueprintCount,
    loading
  } = useProjects();

  const [showGenerateModal, setShowGenerateModal] = useState(
    searchParams.get('generate') === 'true'
  );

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
        <div>Loading blueprint...</div>
      </div>
    );
  }

  if (!activeProject || !token) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '3.5rem' }}>
        <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>📐</div>
        <h3>Project not found</h3>
        <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', marginBottom: '1.5rem' }}>
          Please select a valid project to inspect its blueprints and development tasks.
        </p>
        <Link to="/app/projects" className="btn btn-primary" style={{ textDecoration: 'none' }}>
          Back to Projects
        </Link>
      </div>
    );
  }

  return (
    <div>
      {/* Top Navigation Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Link to={`/app/projects/${activeProject._id}`} className="btn btn-secondary" style={{ textDecoration: 'none' }}>
            ← Back to Workspace
          </Link>
          <span style={{ fontSize: '1.25rem', fontWeight: 700, color: '#f8fafc' }}>
            {activeProject.name} — Architecture & Blueprint
          </span>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <Link
            to={`/app/projects/${activeProject._id}/investigation`}
            className="btn btn-secondary"
            style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <span>🔬</span>
            <span>View Findings</span>
          </Link>
        </div>
      </div>

      <BlueprintDashboard
        key={activeProject._id}
        projectId={activeProject._id}
        projectName={activeProject.name}
        token={token}
        initialShowGenerateModal={showGenerateModal}
        onCloseGenerateModal={() => setShowGenerateModal(false)}
        onBlueprintsChange={(count) => setBlueprintCount(count)}
        onOpenUpload={() => navigate(`/app/projects/${activeProject._id}`)}
        onBack={() => navigate(`/app/projects/${activeProject._id}`)}
      />
    </div>
  );
};
