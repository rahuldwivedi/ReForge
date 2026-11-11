import assert from 'node:assert';
import { verifyBinaryIdentity } from '../../dist/index.js';

console.log('Running @reforge/blueprint identity-verifier test suite...');

// Test 1: Detects package mismatch between project title and empirical binary
const apkEvidence = [
  {
    evidenceId: 'EV-0001',
    sourceArtifactId: 'art-001',
    sourceLocator: { filePath: 'AndroidManifest.xml', symbol: 'com.uptodown.activities.MainActivity' },
    observationType: 'config_manifest',
    tool: 'REA',
    toolVersion: '6.9.0',
    digest: '1111111111111111111111111111111111111111111111111111111111111111',
    dataSnippet: '<activity android:name="com.uptodown.activities.MainActivity"/>',
    limitations: []
  }
];

const check1 = verifyBinaryIdentity('Kundali App', apkEvidence);
assert.strictEqual(check1.isMismatch, true, 'Should detect mismatch between Kundali App and com.uptodown');
assert.strictEqual(check1.detectedPackageId, 'com.uptodown');
assert.ok(check1.warningNotice?.includes('Kundali App'));
assert.ok(check1.warningNotice?.includes('com.uptodown'));
console.log('✓ Test 1: Binary identity mismatch detected for title collision');

// Test 2: Recognizes matching project name and package ID
const check2 = verifyBinaryIdentity('Uptodown App Store', apkEvidence);
assert.strictEqual(check2.isMismatch, false, 'Should recognize match between Uptodown App Store and com.uptodown');
assert.strictEqual(check2.warningNotice, undefined);
console.log('✓ Test 2: Binary identity matches when project title aligns with package ID');

// Test 3: Detects npm package manifest from package.json
const npmEvidence = [
  {
    evidenceId: 'EV-0002',
    sourceArtifactId: 'art-002',
    sourceLocator: { filePath: 'package.json', symbol: 'synthetic-electron-app' },
    observationType: 'config_manifest',
    tool: 'REA',
    toolVersion: '6.9.0',
    digest: '2222222222222222222222222222222222222222222222222222222222222222',
    dataSnippet: '{"name": "synthetic-electron-app", "version": "1.0.0"}',
    limitations: []
  }
];

const check3 = verifyBinaryIdentity('Crypto Tracker Pro', npmEvidence);
assert.strictEqual(check3.isMismatch, true, 'Should detect mismatch between Crypto Tracker Pro and synthetic-electron-app');
assert.strictEqual(check3.detectedPackageId, 'synthetic-electron-app');
console.log('✓ Test 3: NPM package manifest mismatch detected');

// Test 4: Matches npm package manifest
const check4 = verifyBinaryIdentity('Synthetic Electron App', npmEvidence);
assert.strictEqual(check4.isMismatch, false, 'Should recognize matching npm package');
console.log('✓ Test 4: NPM package manifest match recognized');

// Test 5: Fallback when evidence contains no package identifiers
const emptyCheck = verifyBinaryIdentity('Arbitrary Tool', []);
assert.strictEqual(emptyCheck.detectedPackageId, 'unknown');
assert.strictEqual(emptyCheck.isMismatch, false);
console.log('✓ Test 5: Empty evidence gracefully returns unknown with no mismatch');

// Test 6: Generic names ("Test Project") do not trigger false positive mismatch
const genericCheck = verifyBinaryIdentity('Test Project', apkEvidence);
assert.strictEqual(genericCheck.isMismatch, false, 'Generic test project names should not trigger mismatch');
console.log('✓ Test 6: Generic test names bypass mismatch flag');

console.log('ALL @reforge/blueprint IDENTITY-VERIFIER TESTS PASSED SUCCESSFULLY (6/6).');
