import mongoose from 'mongoose';
import { UserSchema } from '../server/src/users/schemas/user.schema.js';
import { ProjectSchema } from '../server/src/projects/schemas/project.schema.js';
import { SourceArtifactModelSchema } from '../server/src/sources/schemas/source-artifact.schema.js';
import { AnalysisJobModelSchema } from '../server/src/jobs/schemas/analysis-job.schema.js';
import { EvidenceRecordModelSchema } from '../server/src/analysis/schemas/evidence-record.schema.js';
import { FindingModelSchema } from '../server/src/analysis/schemas/finding.schema.js';
import { BlueprintModelSchema } from '../server/src/blueprint/schemas/blueprint.schema.js';
import { BlueprintExportModelSchema } from '../server/src/blueprint/schemas/blueprint-export.schema.js';
import { ProgressTrackerModelSchema } from '../server/src/blueprint/schemas/progress-tracker.schema.js';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/reforge';

async function syncIndexes() {
  console.log(`Connecting to MongoDB at ${MONGODB_URI}...`);
  const conn = await mongoose.connect(MONGODB_URI);

  try {
    console.log('Registering models...');
    const UserModel = conn.model('User', UserSchema, 'users');
    const ProjectModel = conn.model('Project', ProjectSchema, 'projects');
    const ArtifactModel = conn.model('SourceArtifact', SourceArtifactModelSchema, 'source_artifacts');
    const JobModel = conn.model('AnalysisJob', AnalysisJobModelSchema, 'analysis_jobs');
    const EvidenceModel = conn.model('EvidenceRecord', EvidenceRecordModelSchema, 'evidence_records');
    const FindingModel = conn.model('Finding', FindingModelSchema, 'findings');
    const BlueprintModel = conn.model('Blueprint', BlueprintModelSchema, 'blueprints');
    const BlueprintExportModel = conn.model('BlueprintExport', BlueprintExportModelSchema, 'blueprint_exports');
    const ProgressTrackerModel = conn.model('ProgressTracker', ProgressTrackerModelSchema, 'progress_trackers');

    console.log('Synchronizing indexes for User model...');
    await UserModel.syncIndexes();
    const userIndexes = await UserModel.collection.indexes();
    console.log('User indexes:', userIndexes.map((i) => i.name));

    console.log('Synchronizing indexes for Project model...');
    await ProjectModel.syncIndexes();
    const projectIndexes = await ProjectModel.collection.indexes();
    console.log('Project indexes:', projectIndexes.map((i) => i.name));

    console.log('Synchronizing indexes for SourceArtifact model...');
    await ArtifactModel.syncIndexes();
    const artifactIndexes = await ArtifactModel.collection.indexes();
    console.log('SourceArtifact indexes:', artifactIndexes.map((i) => i.name));

    console.log('Synchronizing indexes for AnalysisJob model...');
    await JobModel.syncIndexes();
    const jobIndexes = await JobModel.collection.indexes();
    console.log('AnalysisJob indexes:', jobIndexes.map((i) => i.name));

    console.log('Synchronizing indexes for EvidenceRecord model...');
    await EvidenceModel.syncIndexes();
    const evidenceIndexes = await EvidenceModel.collection.indexes();
    console.log('EvidenceRecord indexes:', evidenceIndexes.map((i) => i.name));

    console.log('Synchronizing indexes for Finding model...');
    await FindingModel.syncIndexes();
    const findingIndexes = await FindingModel.collection.indexes();
    console.log('Finding indexes:', findingIndexes.map((i) => i.name));

    console.log('Synchronizing indexes for Blueprint model...');
    await BlueprintModel.syncIndexes();
    const blueprintIndexes = await BlueprintModel.collection.indexes();
    console.log('Blueprint indexes:', blueprintIndexes.map((i) => i.name));

    console.log('Synchronizing indexes for BlueprintExport model...');
    await BlueprintExportModel.syncIndexes();
    const exportIndexes = await BlueprintExportModel.collection.indexes();
    console.log('BlueprintExport indexes:', exportIndexes.map((i) => i.name));

    console.log('Synchronizing indexes for ProgressTracker model...');
    await ProgressTrackerModel.syncIndexes();
    const trackerIndexes = await ProgressTrackerModel.collection.indexes();
    console.log('ProgressTracker indexes:', trackerIndexes.map((i) => i.name));

    console.log('Index synchronization completed successfully.');
  } finally {
    await conn.disconnect();
  }
}

syncIndexes().catch((err) => {
  console.error('Failed to sync indexes:', err);
  process.exit(1);
});
