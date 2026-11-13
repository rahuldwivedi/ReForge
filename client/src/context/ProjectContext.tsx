import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { api, type Project, type SourceArtifact, type AnalysisJob } from '../services/api.ts';
import { useAuth } from './AuthContext.tsx';

export interface ProjectContextType {
  projects: Project[];
  selectedProject: Project | null;
  setSelectedProject: (p: Project | null) => void;
  selectProjectById: (id: string) => void;
  artifacts: SourceArtifact[];
  setArtifacts: React.Dispatch<React.SetStateAction<SourceArtifact[]>>;
  jobs: AnalysisJob[];
  setJobs: React.Dispatch<React.SetStateAction<AnalysisJob[]>>;
  loading: boolean;
  error: string | null;
  setError: (err: string | null) => void;
  blueprintCount: number;
  setBlueprintCount: (count: number) => void;
  reloadProjects: () => Promise<void>;
  reloadArtifacts: (projectId?: string) => Promise<void>;
  reloadJobs: (projectId?: string) => Promise<void>;
  cancelJob: (jobId: string) => Promise<void>;
  createProject: (data: { name: string; description: string; intendedUse: string }) => Promise<Project>;
  deleteProject: (projectId: string) => Promise<void>;
  updateProject: (projectId: string, update: Partial<Project>) => Promise<Project>;
  updateProjectVisibility: (projectId: string, visibility: 'private' | 'public') => Promise<Project>;
}

const ProjectContext = createContext<ProjectContextType | undefined>(undefined);

export const ProjectProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [artifacts, setArtifacts] = useState<SourceArtifact[]>([]);
  const [jobs, setJobs] = useState<AnalysisJob[]>([]);
  const [blueprintCount, setBlueprintCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const prevJobsRef = useRef<AnalysisJob[]>([]);

  const reloadProjects = useCallback(async () => {
    if (!token) {
      setProjects([]);
      return;
    }
    try {
      setLoading(true);
      const res = await api.listProjects(token);
      setProjects(res.projects);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to load projects');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (token) {
      reloadProjects();
    } else {
      setProjects([]);
      setSelectedProject(null);
      setArtifacts([]);
      setJobs([]);
      setBlueprintCount(0);
    }
  }, [token, reloadProjects]);

  const selectProjectById = useCallback((id: string) => {
    const found = projects.find((p) => p._id === id);
    if (found) {
      setSelectedProject(found);
    }
  }, [projects]);

  const reloadArtifacts = useCallback(async (projId?: string) => {
    const id = projId || selectedProject?._id;
    if (!token || !id) return;
    try {
      const res = await api.listArtifacts(token, id);
      setArtifacts(res.artifacts);
    } catch (err: any) {
      console.warn('Could not load artifacts:', err.message);
    }
  }, [token, selectedProject]);

  const reloadJobs = useCallback(async (projId?: string) => {
    const id = projId || selectedProject?._id;
    if (!token || !id) return;
    try {
      const res = await api.listJobs(token, id);
      setJobs(res.jobs);
    } catch (err: any) {
      console.warn('Could not poll jobs:', err.message);
    }
  }, [token, selectedProject]);

  const hasActiveJobs = jobs.some((j) => j.status === 'running' || j.status === 'queued');

  // Load artifacts, jobs, and blueprintCount when selectedProject changes
  useEffect(() => {
    if (token && selectedProject) {
      reloadArtifacts(selectedProject._id);
      reloadJobs(selectedProject._id);
      api.listBlueprints(token, selectedProject._id)
        .then((res) => setBlueprintCount(res.blueprints.length))
        .catch(() => setBlueprintCount(0));

      // Subscribe to SSE stream for the active job when running/queued
      const activeJob = jobs.find((j) => j.status === 'running' || j.status === 'queued');
      const abortController = new AbortController();

      if (activeJob && typeof fetch === 'function') {
        const apiBase = (import.meta as any).env?.VITE_API_URL || 'http://localhost:3000/api/v1';
        fetch(`${apiBase}/projects/${selectedProject._id}/jobs/${activeJob.jobId}/events`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: abortController.signal
        })
          .then(async (res) => {
            if (!res.ok || !res.body) return;
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const frames = buffer.split('\n\n');
              buffer = frames.pop() || '';
              for (const frame of frames) {
                const line = frame.split('\n').find((l) => l.startsWith('data: '));
                if (!line) continue;
                try {
                  const updatedJob = JSON.parse(line.slice(6));
                  setJobs((prev) => prev.map((j) => (j.jobId === updatedJob.jobId ? updatedJob : j)));
                } catch {}
              }
            }
            reloadJobs(selectedProject._id);
          })
          .catch(() => {});
      }

      const pollInterval = hasActiveJobs ? 5000 : 8000;
      const interval = setInterval(() => {
        reloadJobs(selectedProject._id);
        api.listBlueprints(token, selectedProject._id)
          .then((res) => setBlueprintCount(res.blueprints.length))
          .catch(() => setBlueprintCount(0));
      }, pollInterval);
      return () => {
        abortController.abort();
        clearInterval(interval);
      };
    } else {
      setArtifacts([]);
      setJobs([]);
      setBlueprintCount(0);
      prevJobsRef.current = [];
    }
  }, [token, selectedProject, hasActiveJobs, reloadArtifacts, reloadJobs]);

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
      reloadArtifacts(selectedProject._id);
    }
  }, [jobs, token, selectedProject, reloadArtifacts]);

  const cancelJob = async (jobId: string) => {
    if (!token || !selectedProject) return;
    try {
      await api.cancelJob(token, selectedProject._id, jobId);
      await reloadJobs(selectedProject._id);
    } catch (err: any) {
      console.error('Failed to cancel job:', err.message);
    }
  };

  const createProject = async (data: { name: string; description: string; intendedUse: string }) => {
    if (!token) throw new Error('Not authenticated');
    const res = await api.createProject(token, data);
    setProjects((prev) => [res.project, ...prev]);
    return res.project;
  };

  const deleteProject = async (projectId: string) => {
    if (!token) throw new Error('Not authenticated');
    await api.deleteProject(token, projectId);
    setProjects((prev) => prev.filter((p) => p._id !== projectId));
    if (selectedProject?._id === projectId) {
      setSelectedProject(null);
    }
  };

  const updateProject = async (projectId: string, update: Partial<Project>) => {
    if (!token) throw new Error('Not authenticated');
    const res = await api.updateProject(token, projectId, update);
    setProjects((prev) => prev.map((p) => (p._id === projectId ? res.project : p)));
    if (selectedProject?._id === projectId) {
      setSelectedProject(res.project);
    }
    return res.project;
  };

  const updateProjectVisibility = async (projectId: string, visibility: 'private' | 'public') => {
    if (!token) throw new Error('Not authenticated');
    const res = await api.updateProjectVisibility(token, projectId, visibility);
    setProjects((prev) => prev.map((p) => (p._id === projectId ? res.project : p)));
    if (selectedProject?._id === projectId) {
      setSelectedProject(res.project);
    }
    return res.project;
  };

  const contextValue = useMemo(() => ({
    projects,
    selectedProject,
    setSelectedProject,
    selectProjectById,
    artifacts,
    setArtifacts,
    jobs,
    setJobs,
    loading,
    error,
    setError,
    blueprintCount,
    setBlueprintCount,
    reloadProjects,
    reloadArtifacts,
    reloadJobs,
    cancelJob,
    createProject,
    deleteProject,
    updateProject,
    updateProjectVisibility
  }), [
    projects,
    selectedProject,
    selectProjectById,
    artifacts,
    jobs,
    loading,
    error,
    blueprintCount,
    reloadProjects,
    reloadArtifacts,
    reloadJobs
  ]);

  return (
    <ProjectContext.Provider value={contextValue}>
      {children}
    </ProjectContext.Provider>
  );
};

export function useProjects(): ProjectContextType {
  const context = useContext(ProjectContext);
  if (!context) {
    throw new Error('useProjects must be used within a ProjectProvider');
  }
  return context;
}
