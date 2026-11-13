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

export interface PublicBlueprintSummary {
  projectId: string;
  name: string;
  slug: string;
  description: string;
  intendedUse?: string;
  targetStack?: {
    frontend?: string;
    backend?: string;
    database?: string;
  };
  sourceFormat?: string;
  findingsCount: number;
  observedCount: number;
  inferredCount: number;
  featuresCount: number;
  tasksCount: number;
  revision: number;
  generatedAt?: string;
  updatedAt?: string;
}

export interface PublicBlueprintDetail {
  project: {
    id: string;
    name: string;
    slug: string;
    description: string;
    intendedUse?: string;
    targetStack?: {
      frontend?: string;
      backend?: string;
      database?: string;
    };
    visibility: 'public';
    updatedAt?: string;
  };
  blueprint?: {
    blueprintId: string;
    revision: number;
    generatedAt: string;
    proposedStack?: any;
    findingsSummary?: {
      total: number;
      observed: number;
      inferred: number;
      unknown: number;
    };
    featuresCount?: number;
    tasksCount?: number;
  };
  documents: string[];
}

export interface User {
  id: string;
  email: string;
  name?: string;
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
  storageState?: 'stored' | 'purged';
  purgedAt?: string;
  retentionPolicy?: 'zero_retention' | 'persistent';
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
    modelSource?: 'configured_override' | 'fallback_cascade' | 'dynamic_discovered' | 'default';
    supportedModels?: string[];
    latencyMs?: number;
    isLocal?: boolean;
  };
}

export interface BlueprintSummary {
  id?: string;
  _id?: string;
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
  id?: string;
  _id?: string;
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
  aiEnrichment?: {
    status: 'success' | 'timed_out' | 'failed' | 'disabled';
    message?: string;
    canRetry?: boolean;
    architectureNarrative?: string;
    architectureDiagram?: string;
    databaseDDL?: string;
    firstPromptInstructions?: string;
    resolvedGapsDoc?: string;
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

async function extractErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const text = await res.text();
    if (!text) {
      return `${fallback} (HTTP ${res.status}: ${res.statusText || 'Empty response'})`;
    }
    try {
      const json = JSON.parse(text);
      return json.message || json.error || fallback;
    } catch {
      return `${fallback}: ${text.slice(0, 150)}`;
    }
  } catch {
    return `${fallback} (Network connection failed)`;
  }
}

export const api = {
  async register(email: string, password: string, name?: string): Promise<{ user: User; token: string }> {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, ...(name ? { name } : {}) })
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Registration failed');
      throw new Error(err);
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
      const err = await extractErrorMessage(res, 'Login failed');
      throw new Error(err);
    }
    return res.json();
  },

  async requestPasswordReset(email: string): Promise<{ message: string; devOtp?: string }> {
    const res = await fetch(`${API_BASE}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to request password reset');
      throw new Error(err);
    }
    return res.json();
  },

  async resetPassword(email: string, otp: string, newPassword: string): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp, newPassword })
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to reset password');
      throw new Error(err);
    }
    return res.json();
  },

  async getMe(token: string): Promise<{ user: User }> {
    const res = await fetch(`${API_BASE}/me`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Unauthorized');
      throw new Error(err);
    }
    return res.json();
  },

  async listProjects(token: string): Promise<{ projects: Project[] }> {
    const res = await fetch(`${API_BASE}/projects`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch projects');
      throw new Error(err);
    }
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
      const err = await extractErrorMessage(res, 'Failed to create project');
      throw new Error(err);
    }
    return res.json();
  },

  async getProject(token: string, id: string): Promise<{ project: Project }> {
    const res = await fetch(`${API_BASE}/projects/${id}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch project');
      throw new Error(err);
    }
    return res.json();
  },

  async deleteProject(token: string, id: string): Promise<void> {
    const res = await fetch(`${API_BASE}/projects/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to delete project');
      throw new Error(err);
    }
  },

  async updateProject(token: string, id: string, data: { name?: string; description?: string }): Promise<{ project: Project }> {
    const res = await fetch(`${API_BASE}/projects/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to update project');
      throw new Error(err);
    }
    return res.json();
  },

  async getCapabilities(): Promise<Capabilities> {
    const res = await fetch(`${API_BASE}/capabilities`);
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch capabilities');
      throw new Error(err);
    }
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
      const err = await extractErrorMessage(res, 'Artifact upload failed');
      throw new Error(err);
    }
    return res.json();
  },

  async listArtifacts(token: string, projectId: string): Promise<{ artifacts: SourceArtifact[] }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/artifacts`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch artifacts');
      throw new Error(err);
    }
    return res.json();
  },

  async deleteArtifact(token: string, projectId: string, artifactId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/artifacts/${artifactId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to delete artifact');
      throw new Error(err);
    }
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
      const err = await extractErrorMessage(res, 'Job submission failed');
      throw new Error(err);
    }
    return res.json();
  },

  async createAnalysisJob(
    token: string,
    projectId: string,
    sourceArtifactId: string,
    kind: string = 'analysis.run'
  ): Promise<{ job: AnalysisJob; message: string }> {
    return this.createJob(token, projectId, {
      sourceArtifactId,
      kind,
      idempotencyKey: `auto-run-${sourceArtifactId}-${Date.now()}`
    });
  },

  async listJobs(token: string, projectId: string): Promise<{ jobs: AnalysisJob[] }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/jobs`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch jobs');
      throw new Error(err);
    }
    return res.json();
  },

  async getJob(token: string, projectId: string, jobId: string): Promise<{ job: AnalysisJob }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/jobs/${jobId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch job');
      throw new Error(err);
    }
    return res.json();
  },

  async cancelJob(token: string, projectId: string, jobId: string): Promise<{ job: AnalysisJob }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/jobs/${jobId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to cancel job');
      throw new Error(err);
    }
    return res.json();
  },

  async getInvestigationSummary(
    token: string,
    projectId: string,
    sourceArtifactId?: string
  ): Promise<InvestigationSummary> {
    const params = new URLSearchParams();
    if (sourceArtifactId) params.append('sourceArtifactId', sourceArtifactId);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`${API_BASE}/projects/${projectId}/investigation${qs}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch investigation summary');
      throw new Error(err);
    }
    return res.json();
  },

  async listFindings(
    token: string,
    projectId: string,
    filters?: { category?: string; epistemicStatus?: string; search?: string; reviewStatus?: string; sourceArtifactId?: string }
  ): Promise<{ findings: Finding[] }> {
    const params = new URLSearchParams();
    if (filters?.sourceArtifactId) params.append('sourceArtifactId', filters.sourceArtifactId);
    if (filters?.category) params.append('category', filters.category);
    if (filters?.epistemicStatus) params.append('epistemicStatus', filters.epistemicStatus);
    if (filters?.reviewStatus) params.append('reviewStatus', filters.reviewStatus);
    if (filters?.search) params.append('search', filters.search);

    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`${API_BASE}/projects/${projectId}/findings${qs}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch findings');
      throw new Error(err);
    }
    return res.json();
  },

  async getFinding(token: string, projectId: string, findingId: string): Promise<{ finding: Finding; evidence: EvidenceRecord[] }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/findings/${findingId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch finding details');
      throw new Error(err);
    }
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
      const err = await extractErrorMessage(res, 'Failed to update finding review status');
      throw new Error(err);
    }
    return res.json();
  },

  async listEvidence(token: string, projectId: string): Promise<{ evidence: EvidenceRecord[] }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/evidence`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch evidence records');
      throw new Error(err);
    }
    return res.json();
  },

  async getEvidence(token: string, projectId: string, evidenceId: string): Promise<{ evidence: EvidenceRecord }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/evidence/${evidenceId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch evidence record');
      throw new Error(err);
    }
    return res.json();
  },

  // Blueprint API methods
  async generateBlueprint(token: string, projectId: string, data: GenerateBlueprintDto, options?: { async?: boolean }): Promise<{
    jobId?: string;
    status?: string;
    blueprintId?: string;
    quality?: BlueprintValidation;
    fingerprint?: string;
    warnings?: string[];
    message: string;
  }> {
    const query = options?.async !== undefined ? `?async=${options.async}` : '';
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/generate${query}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Blueprint generation failed');
      throw new Error(err);
    }
    return res.json();
  },

  async listBlueprints(token: string, projectId: string): Promise<{ blueprints: BlueprintSummary[] }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch blueprints');
      throw new Error(err);
    }
    return res.json();
  },

  async getBlueprint(token: string, projectId: string, blueprintId: string): Promise<{ blueprint: BlueprintDetail }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch blueprint');
      throw new Error(err);
    }
    return res.json();
  },

  async listBlueprintDocuments(token: string, projectId: string, blueprintId: string): Promise<{ documents: Array<{ path: string }> }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/documents`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch blueprint documents');
      throw new Error(err);
    }
    return res.json();
  },

  async getBlueprintDocument(token: string, projectId: string, blueprintId: string, documentPath: string): Promise<{ content: string }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/documents/${documentPath}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch blueprint document');
      throw new Error(err);
    }
    return res.json();
  },

  async validateBlueprint(token: string, projectId: string, blueprintId: string): Promise<BlueprintValidation> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/validation`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to validate blueprint');
      throw new Error(err);
    }
    return res.json();
  },

  async deleteBlueprint(token: string, projectId: string, blueprintId: string, revision?: number): Promise<void> {
    const url = revision !== undefined
      ? `${API_BASE}/projects/${projectId}/blueprints/${blueprintId}?revision=${revision}`
      : `${API_BASE}/projects/${projectId}/blueprints/${blueprintId}`;
    const res = await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to delete blueprint');
      throw new Error(err);
    }
  },

  // Blueprint AI Enrichment API
  async enrichBlueprint(token: string, projectId: string, blueprintId: string, targetStack?: { frontend?: string; backend?: string; database?: string }): Promise<{ blueprintId: string; aiEnrichment: any }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/enrich`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ targetStack })
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Blueprint re-enrichment failed');
      throw new Error(err);
    }
    return res.json();
  },

  // Blueprint Project Update API
  async updateBlueprintProject(token: string, projectId: string, blueprintId: string, data: { name?: string; description?: string; targetStack?: { frontend?: string; backend?: string; database?: string }; intendedUse?: string }): Promise<{ blueprintId: string; project: any }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/project`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to update blueprint project');
      throw new Error(err);
    }
    return res.json();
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
      const err = await extractErrorMessage(res, 'Export generation failed');
      throw new Error(err);
    }
    return res.json();
  },

  async listBlueprintExports(token: string, projectId: string, blueprintId: string): Promise<{ exports: BlueprintExport[] }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/exports`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch exports');
      throw new Error(err);
    }
    return res.json();
  },

  async getBlueprintExport(token: string, projectId: string, blueprintId: string, exportId: string): Promise<{ export: BlueprintExport }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/exports/${exportId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch export');
      throw new Error(err);
    }
    return res.json();
  },

  async downloadBlueprintExport(token: string, projectId: string, blueprintId: string, exportId: string): Promise<Blob> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/exports/${exportId}/download`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to download export');
      throw new Error(err);
    }
    return res.blob();
  },

  async deleteBlueprintExport(token: string, projectId: string, blueprintId: string, exportId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/blueprints/${blueprintId}/exports/${exportId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to delete export');
      throw new Error(err);
    }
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
      const err = await extractErrorMessage(res, 'Tracker generation failed');
      throw new Error(err);
    }
    return res.json();
  },

  async listProgressTrackers(token: string, projectId: string): Promise<{ trackers: ProgressTracker[] }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/progress/trackers`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch trackers');
      throw new Error(err);
    }
    return res.json();
  },

  async getProgressTracker(token: string, projectId: string, blueprintId: string): Promise<{ tracker: ProgressTracker }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}/progress/trackers/${blueprintId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch tracker');
      throw new Error(err);
    }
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
      const err = await extractErrorMessage(res, 'Failed to update task status');
      throw new Error(err);
    }
    return res.json();
  },

  // Public Showcase API methods
  async listPublicBlueprints(): Promise<{ blueprints: PublicBlueprintSummary[] }> {
    const res = await fetch(`${API_BASE}/public/blueprints`);
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch public blueprints');
      throw new Error(err);
    }
    return res.json();
  },

  async getPublicBlueprint(projectId: string): Promise<PublicBlueprintDetail> {
    const res = await fetch(`${API_BASE}/public/blueprints/${projectId}`);
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch public blueprint detail');
      throw new Error(err);
    }
    return res.json();
  },

  async getPublicBlueprintDocuments(projectId: string): Promise<{ documents: string[] }> {
    const res = await fetch(`${API_BASE}/public/blueprints/${projectId}/documents`);
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch public blueprint documents');
      throw new Error(err);
    }
    return res.json();
  },

  async getPublicBlueprintDocument(projectId: string, documentPath: string): Promise<{ content: string }> {
    const res = await fetch(`${API_BASE}/public/blueprints/${projectId}/documents/${documentPath}`);
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to fetch public blueprint document');
      throw new Error(err);
    }
    return res.json();
  },

  async downloadPublicBlueprintZip(projectId: string): Promise<Blob> {
    const res = await fetch(`${API_BASE}/public/blueprints/${projectId}/download`);
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to download public blueprint ZIP');
      throw new Error(err);
    }
    return res.blob();
  },

  async updateProjectVisibility(token: string, projectId: string, visibility: 'private' | 'public'): Promise<{ project: Project }> {
    const res = await fetch(`${API_BASE}/projects/${projectId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ visibility })
    });
    if (!res.ok) {
      const err = await extractErrorMessage(res, 'Failed to update project visibility');
      throw new Error(err);
    }
    return res.json();
  }
};
