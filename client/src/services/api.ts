export interface Project {
  _id: string;
  name: string;
  slug: string;
  description: string;
  targetStack: {
    frontend?: string;
    backend?: string;
    database?: string;
  };
  intendedUse: string;
  visibility: string;
  status: string;
  createdAt: string;
}

export interface User {
  id: string;
  email: string;
  role: string;
}

export interface SourceArtifact {
  _id: string;
  projectId: string;
  ownerId: string;
  originalFilename: string;
  sizeBytes: number;
  sha256: string;
  detectedFormat: string;
  status: string;
  entryCount: number;
  uncompressedSizeBytes: number;
  createdAt: string;
}

export interface AnalysisJob {
  jobId: string;
  projectId: string;
  sourceArtifactId: string;
  kind: string;
  status: 'queued' | 'running' | 'completed' | 'partial' | 'failed' | 'canceled';
  stage: string;
  idempotencyKey: string;
  progressPercent: number;
  currentMilestone: string;
  errorCode?: string;
  errorSummary?: string;
  resultRef?: string;
  logs: string[];
  createdAt: string;
}

export interface Capabilities {
  engine: string;
  engineVersion: string;
  ready: boolean;
  supportedFormats: Array<{
    format: string;
    name: string;
    extension: string;
    supported: boolean;
    description: string;
  }>;
  systemStatus: {
    dockerAvailable: boolean;
    isolationMode: string;
    maxFileSizeMb: number;
    externalLlmEnabled: boolean;
    redisConnected: boolean;
  };
}

const API_BASE = '/api/v1';

export const api = {
  async register(email: string, password: string): Promise<{ user: User; token: string }> {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Registration failed');
    }
    return res.json();
  },

  async login(email: string, password: string): Promise<{ user: User; token: string }> {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Login failed');
    }
    return res.json();
  },

  async getMe(token: string): Promise<{ user: User }> {
    const res = await fetch(`${API_BASE}/me`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Unauthorized');
    return res.json();
  },

  async listProjects(token: string): Promise<{ projects: Project[] }> {
    const res = await fetch(`${API_BASE}/projects`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch projects');
    return res.json();
  },

  async createProject(token: string, data: {
    name: string;
    description: string;
    intendedUse: string;
    targetStack: { frontend: string; backend: string; database: string };
  }): Promise<{ project: Project }> {
    const res = await fetch(`${API_BASE}/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Failed to create project');
    }
    return res.json();
  },

  async getProject(token: string, id: string): Promise<{ project: Project }> {
    const res = await fetch(`${API_BASE}/projects/${id}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch project');
    return res.json();
  },

  async deleteProject(token: string, id: string): Promise<void> {
    const res = await fetch(`${API_BASE}/projects/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to delete project');
  },

  async getCapabilities(): Promise<Capabilities> {
    const res = await fetch(`${API_BASE}/capabilities`);
    if (!res.ok) throw new Error('Failed to fetch capabilities');
    return res.json();
  },

  async uploadArtifact(
    token: string,
    projectId: string,
    file: File,
    attestation: {
      acknowledgedLawfulUse: boolean;
      rightsHolderDeclaration: boolean;
      intendedPurpose: string;
      ipOwnershipAcknowledged: boolean;
    }
  ): Promise<{ artifact: SourceArtifact; message: string }> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('attestation', JSON.stringify(attestation));

    const res = await fetch(`${API_BASE}/projects/${projectId}/artifacts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`
      },
      body: formData
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Artifact upload failed');
    }
    return res.json();
  },

  async listArtifacts(token: string, projectId: string): Promise<{ artifacts: SourceArtifact[] }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/artifacts`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch artifacts');
    return res.json();
  },

  async deleteArtifact(token: string, projectId: string, artifactId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/artifacts/${artifactId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to delete artifact');
  },

  async createJob(token: string, projectId: string, data: {
    sourceArtifactId: string;
    kind?: string;
    idempotencyKey?: string;
  }): Promise<{ job: AnalysisJob; message: string }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/jobs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Job submission failed');
    }
    return res.json();
  },

  async listJobs(token: string, projectId: string): Promise<{ jobs: AnalysisJob[] }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/jobs`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch jobs');
    return res.json();
  },

  async getJob(token: string, projectId: string, jobId: string): Promise<{ job: AnalysisJob }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/jobs/${jobId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch job');
    return res.json();
  },

  async cancelJob(token: string, projectId: string, jobId: string): Promise<{ job: AnalysisJob }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/jobs/${jobId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Failed to cancel job');
    }
    return res.json();
  }
};
