import { z } from 'zod';
import { AuthorizationAttestationSchema } from './policy.js';

export const DetectedFormatSchema = z.enum([
  'javascript_bundle',
  'electron_asar',
  'zip_archive',
  'tar_archive',
  'android_apk',
  'java_jar',
  'windows_pe',
  'debian_package',
  'macos_dmg',
  'macos_app_bundle',
  'unknown'
]);
export type DetectedFormat = z.infer<typeof DetectedFormatSchema>;

export const ArtifactStatusSchema = z.enum([
  'uploaded',
  'validated',
  'rejected',
  'deleted'
]);
export type ArtifactStatus = z.infer<typeof ArtifactStatusSchema>;

export const StorageStateSchema = z.enum(['stored', 'purged']);
export type StorageState = z.infer<typeof StorageStateSchema>;

export const RetentionPolicySchema = z.enum(['zero_retention', 'persistent']);
export type RetentionPolicy = z.infer<typeof RetentionPolicySchema>;

export const SourceArtifactSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  ownerId: z.string().min(1),
  originalFilename: z.string().min(1),
  sizeBytes: z.number().int().nonnegative(),
  sha256: z.string().length(64),
  detectedFormat: DetectedFormatSchema,
  status: ArtifactStatusSchema.default('uploaded'),
  storageState: StorageStateSchema.default('stored'),
  storagePath: z.string().optional(),
  purgedAt: z.coerce.date().optional(),
  retentionPolicy: RetentionPolicySchema.default('zero_retention'),
  attestation: AuthorizationAttestationSchema,
  metadata: z.record(z.unknown()).optional(),
  createdAt: z.date().default(() => new Date()),
  updatedAt: z.date().default(() => new Date())
});
export type SourceArtifact = z.infer<typeof SourceArtifactSchema>;

export const UploadArtifactResponseSchema = z.object({
  artifact: SourceArtifactSchema,
  message: z.string()
});
export type UploadArtifactResponse = z.infer<typeof UploadArtifactResponseSchema>;
