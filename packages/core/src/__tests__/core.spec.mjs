import assert from 'node:assert';
import {
  canTransitionProject,
  canTransitionJob,
  canTransitionArtifact
} from '../../dist/index.js';

console.log('Running @reforge/core unit test suite...');

// ---------- canTransitionProject ----------
console.log('Testing canTransitionProject...');

// Same status is always allowed
assert.strictEqual(canTransitionProject('active', 'active'), true);
assert.strictEqual(canTransitionProject('archived', 'archived'), true);
assert.strictEqual(canTransitionProject('tombstoned', 'tombstoned'), true);

// Active -> archived / tombstoned
assert.strictEqual(canTransitionProject('active', 'archived'), true);
assert.strictEqual(canTransitionProject('active', 'tombstoned'), true);

// Archived -> active / tombstoned
assert.strictEqual(canTransitionProject('archived', 'active'), true);
assert.strictEqual(canTransitionProject('archived', 'tombstoned'), true);

// Tombstoned -> anything (terminal)
assert.strictEqual(canTransitionProject('tombstoned', 'active'), false);
assert.strictEqual(canTransitionProject('tombstoned', 'archived'), false);
assert.strictEqual(canTransitionProject('tombstoned', 'tombstoned'), true);

// Invalid transitions
assert.strictEqual(canTransitionProject('active', 'unknown'), false);
assert.strictEqual(canTransitionProject('archived', 'unknown'), false);

console.log('  canTransitionProject: all assertions passed');

// ---------- canTransitionJob ----------
console.log('Testing canTransitionJob...');

// Same status is always allowed
assert.strictEqual(canTransitionJob('queued', 'queued'), true);
assert.strictEqual(canTransitionJob('running', 'running'), true);
assert.strictEqual(canTransitionJob('completed', 'completed'), true);
assert.strictEqual(canTransitionJob('partial', 'partial'), true);
assert.strictEqual(canTransitionJob('failed', 'failed'), true);
assert.strictEqual(canTransitionJob('canceled', 'canceled'), true);

// Queued -> running / canceled
assert.strictEqual(canTransitionJob('queued', 'running'), true);
assert.strictEqual(canTransitionJob('queued', 'canceled'), true);

// Running -> completed / partial / failed / canceled / queued
assert.strictEqual(canTransitionJob('running', 'completed'), true);
assert.strictEqual(canTransitionJob('running', 'partial'), true);
assert.strictEqual(canTransitionJob('running', 'failed'), true);
assert.strictEqual(canTransitionJob('running', 'canceled'), true);
assert.strictEqual(canTransitionJob('running', 'queued'), true);

// Failed -> queued / running (retry)
assert.strictEqual(canTransitionJob('failed', 'queued'), true);
assert.strictEqual(canTransitionJob('failed', 'running'), true);

// Terminal states -> nothing else
assert.strictEqual(canTransitionJob('completed', 'running'), false);
assert.strictEqual(canTransitionJob('completed', 'queued'), false);
assert.strictEqual(canTransitionJob('partial', 'running'), false);
assert.strictEqual(canTransitionJob('canceled', 'running'), false);
assert.strictEqual(canTransitionJob('canceled', 'queued'), false);

// Invalid statuses
assert.strictEqual(canTransitionJob('queued', 'unknown'), false);
assert.strictEqual(canTransitionJob('unknown', 'running'), false);

console.log('  canTransitionJob: all assertions passed');

// ---------- canTransitionArtifact ----------
console.log('Testing canTransitionArtifact...');

// Same status is always allowed
assert.strictEqual(canTransitionArtifact('uploaded', 'uploaded'), true);
assert.strictEqual(canTransitionArtifact('validated', 'validated'), true);
assert.strictEqual(canTransitionArtifact('rejected', 'rejected'), true);
assert.strictEqual(canTransitionArtifact('deleted', 'deleted'), true);

// Uploaded -> validated / rejected / deleted
assert.strictEqual(canTransitionArtifact('uploaded', 'validated'), true);
assert.strictEqual(canTransitionArtifact('uploaded', 'rejected'), true);
assert.strictEqual(canTransitionArtifact('uploaded', 'deleted'), true);

// Validated -> deleted
assert.strictEqual(canTransitionArtifact('validated', 'deleted'), true);

// Rejected -> deleted
assert.strictEqual(canTransitionArtifact('rejected', 'deleted'), true);

// Deleted -> nothing (terminal)
assert.strictEqual(canTransitionArtifact('deleted', 'uploaded'), false);
assert.strictEqual(canTransitionArtifact('deleted', 'validated'), false);
assert.strictEqual(canTransitionArtifact('deleted', 'rejected'), false);

// Validated -> validated only (can't go back to uploaded)
assert.strictEqual(canTransitionArtifact('validated', 'uploaded'), false);
assert.strictEqual(canTransitionArtifact('validated', 'rejected'), false);

// Rejected -> rejected only
assert.strictEqual(canTransitionArtifact('rejected', 'uploaded'), false);
assert.strictEqual(canTransitionArtifact('rejected', 'validated'), false);

// Invalid statuses
assert.strictEqual(canTransitionArtifact('uploaded', 'unknown'), false);
assert.strictEqual(canTransitionArtifact('unknown', 'deleted'), false);

console.log('  canTransitionArtifact: all assertions passed');

console.log('ALL @reforge/core TESTS PASSED SUCCESSFULLY.');
