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

export interface Finding {
  findingId: string;
  projectId: string;
  sourceArtifactId: string;
  category: 'feature' | 'screen' | 'api' | 'data_entity' | 'workflow' | 'security';
  title: string;
  statement: string;
  epistemicStatus: 'observed' | 'inferred' | 'proposed' | 'unknown';
  confidence: number;
  confidenceBasis: string;
  evidenceIds: string[];
  limitations: string[];
  reviewStatus: 'pending' | 'accepted' | 'rejected' | 'flagged';
  userCorrection?: string;
  createdAt: string;
}

export interface EvidenceRecord {
  evidenceId: string;
  projectId: string;
  sourceArtifactId: string;
  sourceLocator: {
    filePath: string;
    symbol?: string;
    startOffset?: number;
    endOffset?: number;
  };
  observationType: string;
  tool: string;
  toolVersion: string;
  digest: string;
  dataSnippet: string;
  limitations: string[];
  createdAt: string;
}

export interface InvestigationSummary {
  projectId: string;
  counts: {
    totalFindings: number;
    observed: number;
    inferred: number;
    proposed: number;
    unknown: number;
    byCategory: {
      feature: number;
      api: number;
      screen: number;
      data_entity: number;
      workflow: number;
      security: number;
    };
    evidenceCount: number;
  };
  preflight: {
    ready: boolean;
    version: string;
    diagnostics: string[];
  };
  limitations: string[];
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
  aiProvider?: {
    available: boolean;
    providerId?: string;
    providerName?: string;
    model?: string;
    isLocal?: boolean;
  };
}

export interface BlueprintSummary {
  blueprintId: string;
  revision: number;
  status: string;
  schemaVersion: string;
  quality: {
    status: string;
    errors: string[];
    warnings: string[];
  };
  generatedAt?: string;
  createdAt: string;
}

export interface BlueprintDetail {
  blueprintId: string;
  revision: number;
  schemaVersion: string;
  status: string;
  project: {
    name: string;
    description: string;
    targetStack: Record<string, any>;
    intendedUse: string;
  };
  source: {
    kind: string;
    sha256: string;
    analysisStatus: string;
    reaVersion: string | null;
  };
  quality: {
    status: string;
    errors: string[];
    warnings: string[];
  };
  generation?: {
    generatedAt: string;
    generatorVersion: string;
    inputFingerprint: string;
    reaVersion: string;
    evidenceVersion: string;
    findingVersion: string;
    schemaVersion: string;
    aiProvider: string | null;
    aiModel: string | null;
    deterministic: boolean;
    durationMs: number;
  };
  counts: {
    findings: number;
    evidence: number;
    features: number;
    requirements: number;
    screenSpecs: number;
    userWorkflows: number;
    architecture: number;
    databaseDesign: number;
    apiContracts: number;
    businessRules: number;
    phases: number;
    tasks: number;
    testSpecifications: number;
    decisions: number;
    blockers: number;
    unknowns: number;
    gaps: number;
  };
}

export interface BlueprintDocument {
  path: string;
  content: string;
}

export interface BlueprintValidation {
  passed: boolean;
  errors: string[];
  warnings: string[];
}

export interface BlueprintExport {
  exportId: string;
  blueprintId: string;
  blueprintRevision: number;
  status: 'pending' | 'generating' | 'completed' | 'failed';
  fileSizeBytes?: number;
  manifest?: {
    exportId: string;
    projectId: string;
    blueprintId: string;
    blueprintRevision: number;
    blueprintFingerprint: string;
    createdAt: string;
    formatVersion: string;
    documentPaths: string[];
    checksums: Record<string, string>;
    totalDocuments: number;
    totalSizeBytes: number;
  };
  createdAt: string;
  completedAt?: string;
  errorMessage?: string;
}

export interface ProgressTask {
  taskId: string;
  phaseId: string;
  title: string;
  description: string;
  requirementIds: string[];
  dependsOn: string[];
  acceptanceCriteria: string[];
  status: 'not_started' | 'in_progress' | 'blocked' | 'in_review' | 'done';
  executionOrder: number;
  statusHistory: Array<{
    status: string;
    changedAt: string;
    changedBy: string;
    notes?: string;
  }>;
  evidenceRefs?: string[];
  startedAt?: string;
  completedAt?: string;
}

export interface ProgressTracker {
  projectId: string;
  blueprintId: string;
  blueprintRevision: number;
  tasks: ProgressTask[];
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  blockedTasks: number;
  notStartedTasks: number;
  inReviewTasks: number;
  progressPercent: number;
  lastUpdatedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GenerateBlueprintDto {
  sourceArtifactId: string;
  reviewedFindingIds: string[];
  targetStack?: {
    frontend?: string;
    backend?: string;
    database?: string;
  };
  generationOptions?: {
    deterministic?: boolean;
    enableAI?: boolean;
    aiProvider?: string | null;
    aiModel?: string | null;
    generatorVersion?: string;
    consent?: {
      externalLlmEnabled?: boolean;
      acknowledgedConsent?: boolean;
      consentGrantedAt?: string;
      allowedProviders?: string[];
      redactionRulesAcknowledged?: boolean;
    };
  };
}

export interface UpdateTaskStatusDto {
  status: 'not_started' | 'in_progress' | 'blocked' | 'in_review' | 'done';
  notes?: string;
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
    targetStack?: { frontend?: string; backend?: string; database?: string };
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
  },

  async getInvestigationSummary(token: string, projectId: string): Promise<InvestigationSummary> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/investigation`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch investigation summary');
    return res.json();
  },

  async listFindings(
    token: string,
    projectId: string,
    filters?: { category?: string; epistemicStatus?: string; search?: string; reviewStatus?: string }
  ): Promise<{ findings: Finding[] }> {
    const params = new URLSearchParams();
    if (filters?.category) params.append('category', filters.category);
    if (filters?.epistemicStatus) params.append('epistemicStatus', filters.epistemicStatus);
    if (filters?.reviewStatus) params.append('reviewStatus', filters.reviewStatus);
    if (filters?.search) params.append('search', filters.search);

    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`${API_BASE}/projects/${projectId}/findings${qs}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch findings');
    return res.json();
  },

  async getFinding(token: string, projectId: string, findingId: string): Promise<{ finding: Finding; evidence: EvidenceRecord[] }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/findings/${findingId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch finding details');
    return res.json();
  },

  async reviewFinding(
    token: string,
    projectId: string,
    findingId: string,
    update: { reviewStatus?: string; userCorrection?: string }
  ): Promise<{ finding: Finding; message: string }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/findings/${findingId}/review`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(update)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Failed to update finding review status');
    }
    return res.json();
  },

  async listEvidence(token: string, projectId: string): Promise<{ evidence: EvidenceRecord[] }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/evidence`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch evidence records');
    return res.json();
  },

  async getEvidence(token: string, projectId: string, evidenceId: string): Promise<{ evidence: EvidenceRecord }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/evidence/${evidenceId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch evidence record');
    return res.json();
  },

  // Blueprint API methods
  async generateBlueprint(token: string, projectId: string, data: GenerateBlueprintDto): Promise<{
    blueprintId: string;
    quality: BlueprintValidation;
    fingerprint: string;
    warnings: string[];
    message: string;
  }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Blueprint generation failed');
    }
    return res.json();
  },

  async listBlueprints(token: string, projectId: string): Promise<{ blueprints: BlueprintSummary[] }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch blueprints');
    return res.json();
  },

  async getBlueprint(token: string, projectId: string, blueprintId: string): Promise<{ blueprint: BlueprintDetail }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch blueprint');
    return res.json();
  },

  async listBlueprintDocuments(token: string, projectId: string, blueprintId: string): Promise<{ documents: Array<{ path: string }> }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/documents`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch blueprint documents');
    return res.json();
  },

  async getBlueprintDocument(token: string, projectId: string, blueprintId: string, documentPath: string): Promise<{ content: string }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/documents/${documentPath}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch blueprint document');
    return res.json();
  },

  async validateBlueprint(token: string, projectId: string, blueprintId: string): Promise<BlueprintValidation> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/validation`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to validate blueprint');
    return res.json();
  },

  async deleteBlueprint(token: string, projectId: string, blueprintId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to delete blueprint');
  },

  // Blueprint Export API methods
  async generateBlueprintExport(token: string, projectId: string, blueprintId: string): Promise<{ exportId: string; status: string; message: string }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/exports`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      }
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Export generation failed');
    }
    return res.json();
  },

  async listBlueprintExports(token: string, projectId: string, blueprintId: string): Promise<{ exports: BlueprintExport[] }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/exports`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch exports');
    return res.json();
  },

  async getBlueprintExport(token: string, projectId: string, blueprintId: string, exportId: string): Promise<{ export: BlueprintExport }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/exports/${exportId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch export');
    return res.json();
  },

  async downloadBlueprintExport(token: string, projectId: string, blueprintId: string, exportId: string): Promise<Blob> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/exports/${exportId}/download`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to download export');
    return res.blob();
  },

  async deleteBlueprintExport(token: string, projectId: string, blueprintId: string, exportId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/exports/${exportId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to delete export');
  },

  // Progress Tracker API methods
  async generateProgressTracker(token: string, projectId: string, blueprintId: string): Promise<{ tracker: ProgressTracker }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/progress/trackers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ blueprintId })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Tracker generation failed');
    }
    return res.json();
  },

  async listProgressTrackers(token: string, projectId: string): Promise<{ trackers: ProgressTracker[] }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/progress/trackers`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch trackers');
    return res.json();
  },

  async getProgressTracker(token: string, projectId: string, blueprintId: string): Promise<{ tracker: ProgressTracker }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/progress/trackers/${blueprintId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch tracker');
    return res.json();
  },

  async updateTaskStatus(token: string, projectId: string, blueprintId: string, taskId: string, data: UpdateTaskStatusDto): Promise<{ tracker: ProgressTracker }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/progress/trackers/${blueprintId}/tasks/${taskId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Failed to update task status');
    }
    return res.json();
  }
};
