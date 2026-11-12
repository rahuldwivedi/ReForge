import { useState } from 'react';
import { api, type SourceArtifact, type AnalysisJob } from '../services/api.ts';
import { CustomSelect, type SelectOption } from './CustomSelect.tsx';

const UPLOAD_PURPOSE_OPTIONS: SelectOption[] = [
  { value: 'authorized_modernization', label: 'Authorized Modernization & Architecture Blueprinting' },
  { value: 'interoperability', label: 'Interoperability & Integration Analysis' },
  { value: 'security_audit', label: 'Internal Security & Vulnerability Audit' },
  { value: 'educational_study', label: 'Authorized Educational / Research Study' }
];

export interface ArtifactUploadFormProps {
  token: string;
  projectId: string;
  onUploadSuccess: (artifact: SourceArtifact, job?: AnalysisJob) => void;
  onCancel?: () => void;
}

export function ArtifactUploadForm({ token, projectId, onUploadSuccess, onCancel }: ArtifactUploadFormProps) {
  const [file, setFile] = useState<File | null>(null);
  const [intendedPurpose, setIntendedPurpose] = useState('authorized_modernization');
  const [lawfulUseAck, setLawfulUseAck] = useState(false);
  const [rightsHolderAck, setRightsHolderAck] = useState(false);
  const [ipOwnershipAck, setIpOwnershipAck] = useState(false);
  const [autoAnalyze, setAutoAnalyze] = useState(true);
  const [uploadStage, setUploadStage] = useState<'idle' | 'uploading' | 'initiating_job'>('idle');

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const isFormValid =
    !!file &&
    lawfulUseAck &&
    rightsHolderAck &&
    ipOwnershipAck &&
    file.size <= 200 * 1024 * 1024;

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !isFormValid) return;

    try {
      setUploading(true);
      setUploadStage('uploading');
      setError(null);
      setUploadProgress(30);

      const res = await api.uploadArtifact(token, projectId, file, {
        acknowledgedLawfulUse: true,
        rightsHolderDeclaration: true,
        intendedPurpose,
        ipOwnershipAcknowledged: true
      });

      let createdJob: AnalysisJob | undefined;
      if (autoAnalyze) {
        setUploadStage('initiating_job');
        setUploadProgress(70);
        try {
          const jobRes = await api.createAnalysisJob(token, projectId, res.artifact._id, 'analysis.run');
          createdJob = jobRes.job;
        } catch (jobErr: any) {
          console.warn('Auto-analysis trigger failed:', jobErr);
          // Do not fail upload if job queueing fails; user can manually click Analyze
        }
      }

      setUploadProgress(100);
      onUploadSuccess(res.artifact, createdJob);
      setFile(null);
    } catch (err: any) {
      setError(err.message || 'Artifact upload failed');
    } finally {
      setUploading(false);
      setUploadStage('idle');
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
        <h3 style={{ fontSize: '1.25rem', fontWeight: 600 }}>
          📤 Submit Application Artifact
        </h3>
        {onCancel && (
          <button
            type="button"
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
              fontSize: '1.25rem',
              lineHeight: 1
            }}
            onClick={onCancel}
            title="Close"
          >
            ✕
          </button>
        )}
      </div>
      <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
        Upload a supported application artifact (.js bundle, .asar package, .zip, .tar, .apk, .jar, .exe, .deb, or .dmg) for static reverse engineering analysis.
      </p>

      {error && (
        <div style={{
          backgroundColor: 'rgba(239, 68, 68, 0.1)',
          border: '1px solid var(--danger)',
          borderRadius: '6px',
          padding: '0.75rem',
          color: '#fca5a5',
          fontSize: '0.875rem',
          marginBottom: '1rem'
        }}>
          {error}
        </div>
      )}

      <form onSubmit={handleUpload}>
        <div className="form-group">
          <label>Select Application Package (Max 200MB)</label>
          <input
            type="file"
            className="form-control"
            accept="*/*"
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                const selected = e.target.files[0];
                if (selected.size > 200 * 1024 * 1024) {
                  setError('Selected file exceeds maximum limit of 200MB.');
                  setFile(null);
                } else {
                  setError(null);
                  setFile(selected);
                }
              }
            }}
          />
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
            Supported formats: <strong>JavaScript/Electron</strong> (.js, .asar, .zip), <strong>Android</strong> (.apk), <strong>Java</strong> (.jar), <strong>Windows</strong> (.exe), <strong>Debian</strong> (.deb), <strong>macOS</strong> (.dmg)
          </div>
          {file && (
            <div style={{ fontSize: '0.75rem', color: '#38bdf8', marginTop: '0.25rem' }}>
              Selected: <strong>{file.name}</strong> ({(file.size / (1024 * 1024)).toFixed(2)} MB)
            </div>
          )}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              marginTop: '0.65rem',
              padding: '0.45rem 0.75rem',
              backgroundColor: 'rgba(16, 185, 129, 0.08)',
              border: '1px solid rgba(16, 185, 129, 0.25)',
              borderRadius: '6px',
              fontSize: '0.75rem',
              color: '#34d399',
              lineHeight: 1.4
            }}
          >
            <span>🛡️</span>
            <span>
              <strong>Ephemeral Intake Guarantee:</strong> Raw binaries are permanently purged immediately after AST investigation completes.
            </span>
          </div>
        </div>

        <div className="form-group">
          <label>Intended Analysis Purpose</label>
          <CustomSelect
            value={intendedPurpose}
            onChange={setIntendedPurpose}
            options={UPLOAD_PURPOSE_OPTIONS}
          />
        </div>

        <div style={{
          backgroundColor: 'rgba(15, 23, 42, 0.6)',
          border: '1px solid var(--border)',
          borderRadius: '6px',
          padding: '0.875rem',
          marginBottom: '1.25rem',
          fontSize: '0.8125rem'
        }}>
          <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.5rem' }}>
            ⚖️ Lawful Use & Authorization Attestation
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={lawfulUseAck}
                onChange={(e) => setLawfulUseAck(e.target.checked)}
                style={{ marginTop: '2px' }}
              />
              <span>I confirm that this reverse-engineering investigation is lawful and permitted under applicable jurisdiction laws.</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={rightsHolderAck}
                onChange={(e) => setRightsHolderAck(e.target.checked)}
                style={{ marginTop: '2px' }}
              />
              <span>I declare that I hold rights, permission, or explicit authorization to inspect this software.</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={ipOwnershipAck}
                onChange={(e) => setIpOwnershipAck(e.target.checked)}
                style={{ marginTop: '2px' }}
              />
              <span>I acknowledge that reverse engineering conveys no rights to third-party intellectual property or proprietary assets.</span>
            </label>
          </div>
        </div>

        {/* Phase 11 / Zero-Touch Automated Analysis Option */}
        <div style={{ marginBottom: '1.25rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.85rem' }}>
            <input
              type="checkbox"
              checked={autoAnalyze}
              onChange={(e) => setAutoAnalyze(e.target.checked)}
            />
            <span>🚀 Automatically initiate AST investigation upon upload (Recommended)</span>
          </label>
        </div>

        {uploading && (
          <div style={{ marginBottom: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginBottom: '0.25rem' }}>
              <span>{uploadStage === 'initiating_job' ? 'Starting AST investigation job...' : 'Uploading & validating archive integrity...'}</span>
              <span>{uploadProgress}%</span>
            </div>
            <div style={{ width: '100%', height: '6px', backgroundColor: 'var(--border)', borderRadius: '3px', overflow: 'hidden' }}>
              <div style={{ width: `${uploadProgress}%`, height: '100%', backgroundColor: 'var(--accent)', transition: 'width 0.3s' }} />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
          {onCancel && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onCancel}
              disabled={uploading}
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            className="btn"
            disabled={!isFormValid || uploading}
            style={{ opacity: isFormValid && !uploading ? 1 : 0.6 }}
          >
            {uploadStage === 'initiating_job'
              ? 'Starting Analysis...'
              : uploading
              ? 'Processing Intake...'
              : 'Submit & Verify Artifact'}
          </button>
        </div>
      </form>
    </div>
  );
}
