import mongoose from 'mongoose';
import { UserSchema } from '../server/src/users/schemas/user.schema.js';
import { ProjectSchema } from '../server/src/projects/schemas/project.schema.js';
import { SourceArtifactModelSchema } from '../server/src/sources/schemas/source-artifact.schema.js';
import { AnalysisJobModelSchema } from '../server/src/jobs/schemas/analysis-job.schema.js';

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

    console.log('Index synchronization completed successfully.');
  } finally {
    await conn.disconnect();
  }
}

syncIndexes().catch((err) => {
  console.error('Failed to sync indexes:', err);
  process.exit(1);
});
