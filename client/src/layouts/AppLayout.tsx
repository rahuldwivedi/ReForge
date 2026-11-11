import React, { useState, useRef, useEffect } from 'react';
import { NavLink, Link, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.tsx';
import { ProjectProvider, useProjects } from '../context/ProjectContext.tsx';
import { NotificationCenter } from '../components/NotificationCenter.tsx';
import type { Project } from '../services/api.ts';

function ProjectSelector({
  projects,
  selectedProject,
  onSelectProject
}: {
  projects: Project[];
  selectedProject: Project | null;
  onSelectProject: (projectId: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  if (projects.length === 0) {
    return <span style={{ fontSize: '0.85rem', color: '#64748b' }}>No projects created</span>;
  }

  return (
    <div ref={dropdownRef} style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          minWidth: '220px',
          maxWidth: '320px',
          padding: '0.4rem 0.75rem',
          fontSize: '0.85rem',
          fontWeight: 600,
          backgroundColor: 'var(--bg-secondary)',
          border: '1px solid var(--border)',
          borderRadius: '6px',
          color: 'var(--text-primary)',
          cursor: 'pointer',
          textAlign: 'left'
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
          {selectedProject ? (
            <>
              <span>{selectedProject.name}</span>
              <span style={{ marginLeft: '0.4rem', fontSize: '0.75rem' }}>
                {selectedProject.visibility === 'public' ? '🌐' : '🔒'}
              </span>
            </>
          ) : (
            <span style={{ color: 'var(--text-secondary)' }}>Select a project...</span>
          )}
        </span>
        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', transition: 'transform 0.15s ease' }}>
          {isOpen ? '▴' : '▾'}
        </span>
      </button>

      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            width: '100%',
            minWidth: '260px',
            backgroundColor: '#1e293b',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            borderRadius: '8px',
            boxShadow: '0 12px 28px rgba(0, 0, 0, 0.5)',
            zIndex: 100,
            maxHeight: '280px',
            overflowY: 'auto',
            padding: '0.35rem'
          }}
        >
          {projects.map((p) => {
            const isSelected = selectedProject?._id === p._id;
            return (
              <div
                key={p._id}
                onClick={() => {
                  onSelectProject(p._id);
                  setIsOpen(false);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.5rem 0.75rem',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  backgroundColor: isSelected ? 'rgba(56, 189, 248, 0.15)' : 'transparent',
                  color: isSelected ? '#38bdf8' : 'var(--text-primary)',
                  fontSize: '0.85rem',
                  fontWeight: isSelected ? 600 : 400,
                  transition: 'background-color 0.1s ease',
                  marginBottom: '2px'
                }}
                onMouseEnter={(e) => {
                  if (!isSelected) e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.05)';
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                  {p.name}
                </span>
                <span style={{ fontSize: '0.75rem', marginLeft: '0.5rem', opacity: 0.8 }}>
                  {p.visibility === 'public' ? '🌐 Public' : '🔒 Private'}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AppLayoutInner() {
  const { user, logout } = useAuth();
  const { projects, selectedProject, setSelectedProject, jobs, artifacts, cancelJob } = useProjects();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const closeDrawer = () => setMobileDrawerOpen(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mobileDrawerOpen) {
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileDrawerOpen]);

  useEffect(() => {
    if (mobileDrawerOpen) {
      document.body.classList.add('drawer-open');
    } else {
      document.body.classList.remove('drawer-open');
    }
    return () => {
      document.body.classList.remove('drawer-open');
    };
  }, [mobileDrawerOpen]);

  // Auto-sync selectedProject from URL parameter :projectId if on a project route
  useEffect(() => {
    const match = location.pathname.match(/\/app\/projects\/([a-zA-Z0-9_-]+)/);
    const urlProjectId = match ? match[1] : null;
    if (urlProjectId && projects.length > 0) {
      if (!selectedProject || selectedProject._id !== urlProjectId) {
        const found = projects.find((p) => p._id === urlProjectId);
        if (found) setSelectedProject(found);
      }
    }
  }, [location.pathname, projects, selectedProject, setSelectedProject]);

  const handleSignOut = () => {
    closeDrawer();
    logout();
    navigate('/login');
  };

  const handleProjectSelect = (projId: string) => {
    const proj = projects.find((p) => p._id === projId) || null;
    setSelectedProject(proj);
    if (proj) {
      if (location.pathname.includes('/investigation')) {
        navigate(`/app/projects/${proj._id}/investigation`);
      } else if (location.pathname.includes('/blueprint')) {
        navigate(`/app/projects/${proj._id}/blueprint`);
      } else {
        navigate(`/app/projects/${proj._id}`);
      }
    }
  };

  // Derive breadcrumbs
  const pathParts = location.pathname.split('/').filter(Boolean);
  const breadcrumbs: { label: string; to: string }[] = [];

  if (pathParts[0] === 'app') {
    breadcrumbs.push({ label: 'Console', to: '/app' });
    if (pathParts[1] === 'projects') {
      breadcrumbs.push({ label: 'Projects', to: '/app/projects' });
      if (pathParts[2]) {
        const currentProj = projects.find((p) => p._id === pathParts[2]) || selectedProject;
        breadcrumbs.push({
          label: currentProj?.name || 'Workspace',
          to: `/app/projects/${pathParts[2]}`
        });
        if (pathParts[3] === 'investigation') {
          breadcrumbs.push({ label: 'Investigation & Findings', to: `/app/projects/${pathParts[2]}/investigation` });
        } else if (pathParts[3] === 'blueprint') {
          breadcrumbs.push({ label: 'Blueprint & Docs', to: `/app/projects/${pathParts[2]}/blueprint` });
        }
      }
    } else if (pathParts[1] === 'settings') {
      breadcrumbs.push({ label: 'Settings', to: '/app/settings' });
    }
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh', backgroundColor: 'var(--bg-primary)' }}>
      {/* Mobile Drawer Backdrop */}
      {mobileDrawerOpen && (
        <div
          className="app-sidebar-backdrop"
          onClick={closeDrawer}
          aria-label="Close navigation"
        />
      )}

      {/* Sidebar Navigation (Desktop Permanent / Mobile Drawer) */}
      <aside className={`app-layout-sidebar ${mobileDrawerOpen ? 'mobile-open' : ''}`}>
        {/* Brand Mark & Mobile Close Action */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem'
          }}
        >
          <Link
            to="/app"
            onClick={closeDrawer}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              textDecoration: 'none',
              color: 'inherit'
            }}
          >
            <img
              src="/reforge-logo.svg"
              alt="ReForge Logo"
              style={{ width: '32px', height: '32px', borderRadius: '8px' }}
            />
            <div>
              <div
                style={{
                  fontSize: '1.2rem',
                  fontWeight: 800,
                  letterSpacing: '-0.025em',
                  background: 'linear-gradient(135deg, #38bdf8 0%, #818cf8 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  lineHeight: 1.2
                }}
              >
                ReForge
              </div>
              <div style={{ fontSize: '0.65rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600 }}>
                SaaS Console
              </div>
            </div>
          </Link>

          <button
            type="button"
            className="app-mobile-close-btn"
            onClick={closeDrawer}
            aria-label="Close navigation"
          >
            ✕
          </button>
        </div>

        {/* Main Nav Items */}
        <nav style={{ padding: '1.25rem 0.75rem', flex: 1, display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <NavLink
            to="/app"
            end
            onClick={closeDrawer}
            style={({ isActive }) => ({
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              padding: '0.65rem 0.85rem',
              borderRadius: '8px',
              textDecoration: 'none',
              fontSize: '0.875rem',
              fontWeight: isActive ? 600 : 500,
              color: isActive ? '#38bdf8' : 'var(--text-secondary)',
              backgroundColor: isActive ? 'rgba(56, 189, 248, 0.12)' : 'transparent',
              border: isActive ? '1px solid rgba(56, 189, 248, 0.25)' : '1px solid transparent',
              transition: 'all 0.15s ease'
            })}
          >
            <span style={{ fontSize: '1.1rem' }}>📊</span>
            <span>Dashboard</span>
          </NavLink>

          <NavLink
            to="/app/projects"
            onClick={closeDrawer}
            style={({ isActive }) => ({
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              padding: '0.65rem 0.85rem',
              borderRadius: '8px',
              textDecoration: 'none',
              fontSize: '0.875rem',
              fontWeight: isActive ? 600 : 500,
              color: isActive ? '#38bdf8' : 'var(--text-secondary)',
              backgroundColor: isActive ? 'rgba(56, 189, 248, 0.12)' : 'transparent',
              border: isActive ? '1px solid rgba(56, 189, 248, 0.25)' : '1px solid transparent',
              transition: 'all 0.15s ease'
            })}
          >
            <span style={{ fontSize: '1.1rem' }}>📂</span>
            <span>Projects</span>
          </NavLink>

          <NavLink
            to="/app/settings"
            onClick={closeDrawer}
            style={({ isActive }) => ({
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              padding: '0.65rem 0.85rem',
              borderRadius: '8px',
              textDecoration: 'none',
              fontSize: '0.875rem',
              fontWeight: isActive ? 600 : 500,
              color: isActive ? '#38bdf8' : 'var(--text-secondary)',
              backgroundColor: isActive ? 'rgba(56, 189, 248, 0.12)' : 'transparent',
              border: isActive ? '1px solid rgba(56, 189, 248, 0.25)' : '1px solid transparent',
              transition: 'all 0.15s ease'
            })}
          >
            <span style={{ fontSize: '1.1rem' }}>⚙️</span>
            <span>Settings</span>
          </NavLink>
        </nav>

        {/* User Info & Sign Out */}
        <div
          style={{
            padding: '1rem',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            backgroundColor: 'rgba(15, 23, 42, 0.6)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                backgroundColor: 'rgba(56, 189, 248, 0.2)',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                color: '#38bdf8',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.875rem',
                fontWeight: 700
              }}
            >
              {user?.email?.charAt(0).toUpperCase() || 'U'}
            </div>
            <div style={{ overflow: 'hidden', flex: 1 }}>
              <div
                style={{
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  color: '#f8fafc',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}
              >
                {user?.email || 'Authenticated User'}
              </div>
              <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                {user?.role ? user.role.toUpperCase() : 'USER'}
              </div>
            </div>
          </div>

          <button
            onClick={handleSignOut}
            className="btn btn-secondary"
            style={{
              width: '100%',
              padding: '0.4rem',
              fontSize: '0.8rem',
              justifyContent: 'center',
              borderColor: 'rgba(239, 68, 68, 0.3)',
              color: '#fca5a5'
            }}
          >
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* Top Header Bar */}
        <header className="app-header">
          {/* Hamburger (Mobile) & Active Project Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button
              type="button"
              className="app-hamburger-btn"
              onClick={() => setMobileDrawerOpen((prev) => !prev)}
              aria-label="Toggle navigation drawer"
            >
              ☰
            </button>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>
              Project:
            </span>
            <ProjectSelector
              projects={projects}
              selectedProject={selectedProject}
              onSelectProject={handleProjectSelect}
            />
          </div>

          {/* Right Header items: Notification Center */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <NotificationCenter
              jobs={jobs}
              artifacts={artifacts}
              onCancelJob={cancelJob}
            />
          </div>
        </header>

        {/* Breadcrumb Context Bar */}
        {breadcrumbs.length > 0 && (
          <div
            style={{
              padding: '0.6rem 2rem',
              backgroundColor: 'rgba(30, 41, 59, 0.4)',
              borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: '0.8rem',
              color: 'var(--text-secondary)',
              overflowX: 'auto',
              whiteSpace: 'nowrap'
            }}
          >
            {breadcrumbs.map((crumb, idx) => (
              <React.Fragment key={crumb.to}>
                {idx > 0 && <span style={{ color: '#64748b' }}>/</span>}
                {idx === breadcrumbs.length - 1 ? (
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{crumb.label}</span>
                ) : (
                  <Link
                    to={crumb.to}
                    style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = '#38bdf8')}
                    onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-secondary)')}
                  >
                    {crumb.label}
                  </Link>
                )}
              </React.Fragment>
            ))}
          </div>
        )}

        {/* Scrollable Main Area */}
        <main className="app-main-content">
          <div style={{ maxWidth: '1280px', margin: '0 auto' }}>
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

export const AppLayout: React.FC = () => {
  return (
    <ProjectProvider>
      <AppLayoutInner />
    </ProjectProvider>
  );
};
