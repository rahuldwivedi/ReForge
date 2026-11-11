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

// Test 7: Universal vendor library skipping across APK, Windows PE, and macOS DMG
// 7a. APK skips vendor libraries and permissions
const vendorApkEvidence = [
  {
    evidenceId: 'EV-VEND-01',
    sourceArtifactId: 'art-vend',
    sourceLocator: { filePath: 'AndroidManifest.xml', symbol: 'android.permission.CAMERA' },
    observationType: 'config_manifest',
    tool: 'REA',
    toolVersion: '6.9.0',
    digest: '3333333333333333333333333333333333333333333333333333333333333333',
    dataSnippet: '<uses-permission android:name="android.permission.CAMERA"/>',
    limitations: []
  },
  {
    evidenceId: 'EV-VEND-02',
    sourceArtifactId: 'art-vend',
    sourceLocator: { filePath: 'AndroidManifest.xml', symbol: 'com.google.android.libraries.phenotype.RegistrationService' },
    observationType: 'config_manifest',
    tool: 'REA',
    toolVersion: '6.9.0',
    digest: '4444444444444444444444444444444444444444444444444444444444444444',
    dataSnippet: '<service android:name="com.google.android.libraries.phenotype.RegistrationService"/>',
    limitations: []
  },
  {
    evidenceId: 'EV-VEND-03',
    sourceArtifactId: 'art-vend',
    sourceLocator: { filePath: 'AndroidManifest.xml', symbol: 'com.google.android.apps.authenticator2.AuthenticatorActivity' },
    observationType: 'config_manifest',
    tool: 'REA',
    toolVersion: '6.9.0',
    digest: '5555555555555555555555555555555555555555555555555555555555555555',
    dataSnippet: '<activity android:name="com.google.android.apps.authenticator2.AuthenticatorActivity"/>',
    limitations: []
  }
];

const apkCheck = verifyBinaryIdentity('Authentication App', vendorApkEvidence);
assert.strictEqual(apkCheck.detectedPackageId, 'com.google.android.apps.authenticator2');
assert.strictEqual(apkCheck.isMismatch, false, 'Authentication App matches authenticator2 package without false positive');

// 7b. Windows PE skips vcruntime140.dll and kernel32.dll
const winPeEvidence = [
  {
    evidenceId: 'EV-WIN-01',
    sourceArtifactId: 'art-win',
    sourceLocator: { filePath: 'imports', symbol: 'kernel32.dll' },
    observationType: 'ast_structure',
    tool: 'REA',
    toolVersion: '6.9.0',
    digest: '6666666666666666666666666666666666666666666666666666666666666666',
    dataSnippet: 'Import kernel32.dll',
    limitations: []
  },
  {
    evidenceId: 'EV-WIN-02',
    sourceArtifactId: 'art-win',
    sourceLocator: { filePath: 'imports', symbol: 'vcruntime140.dll' },
    observationType: 'ast_structure',
    tool: 'REA',
    toolVersion: '6.9.0',
    digest: '7777777777777777777777777777777777777777777777777777777777777777',
    dataSnippet: 'Import vcruntime140.dll',
    limitations: []
  },
  {
    evidenceId: 'EV-WIN-03',
    sourceArtifactId: 'art-win',
    sourceLocator: { filePath: 'PE_HEADER', symbol: 'WinMain' },
    observationType: 'config_manifest',
    tool: 'REA',
    toolVersion: '6.9.0',
    digest: '8888888888888888888888888888888888888888888888888888888888888888',
    dataSnippet: 'ProductName: "DatabaseManager"\nOriginalFilename: "DatabaseManager.exe"',
    limitations: []
  }
];

const winCheck = verifyBinaryIdentity('Database Manager Pro', winPeEvidence);
assert.strictEqual(winCheck.detectedPackageId, 'DatabaseManager');
assert.strictEqual(winCheck.isMismatch, false);

// 7c. macOS DMG skips Frameworks inside /Contents/Frameworks/
const macEvidence = [
  {
    evidenceId: 'EV-MAC-01',
    sourceArtifactId: 'art-mac',
    sourceLocator: { filePath: '/Contents/Frameworks/Sparkle.framework', symbol: 'Sparkle' },
    observationType: 'ast_structure',
    tool: 'REA',
    toolVersion: '6.9.0',
    digest: '9999999999999999999999999999999999999999999999999999999999999999',
    dataSnippet: 'Linked /Contents/Frameworks/Sparkle.framework',
    limitations: []
  },
  {
    evidenceId: 'EV-MAC-02',
    sourceArtifactId: 'art-mac',
    sourceLocator: { filePath: 'Info.plist', symbol: 'CFBundleIdentifier' },
    observationType: 'config_manifest',
    tool: 'REA',
    toolVersion: '6.9.0',
    digest: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    dataSnippet: '<key>CFBundleIdentifier</key><string>com.reforge.videoplayer</string>',
    limitations: []
  }
];

const macCheck = verifyBinaryIdentity('Video Player', macEvidence);
assert.strictEqual(macCheck.detectedPackageId, 'com.reforge.videoplayer');
assert.strictEqual(macCheck.isMismatch, false);
console.log('✓ Test 7: Universal vendor library skipping across APK, Windows PE, and macOS DMG');

// Test 8: Archive containing environment variables (CLOUDFLARE_ACCOUNT_ID) and folder name StoryClip-CLI-master
const storyClipEvidence = [
  {
    evidenceId: 'EV-SC-01',
    sourceArtifactId: 'art-sc',
    sourceLocator: { filePath: 'StoryClip-CLI-master/src/providers/cloudflare_flux_provider.py', symbol: 'CLOUDFLARE_ACCOUNT_ID' },
    observationType: 'config_env_var',
    tool: 'SourceAnalysisAdapter',
    toolVersion: '1.0.0',
    digest: '1111111111111111111111111111111111111111111111111111111111111111',
    dataSnippet: 'os.getenv("CLOUDFLARE_ACCOUNT_ID")',
    limitations: []
  },
  {
    evidenceId: 'EV-SC-02',
    sourceArtifactId: 'art-sc',
    sourceLocator: { filePath: 'StoryClip-CLI-master/src/providers/pexels_video_provider.py', symbol: 'PEXELS_API_KEY' },
    observationType: 'config_env_var',
    tool: 'SourceAnalysisAdapter',
    toolVersion: '1.0.0',
    digest: '2222222222222222222222222222222222222222222222222222222222222222',
    dataSnippet: 'os.getenv("PEXELS_API_KEY")',
    limitations: []
  },
  {
    evidenceId: 'EV-SC-03',
    sourceArtifactId: 'art-sc',
    sourceLocator: { filePath: 'StoryClip-CLI-master/src/main.py', symbol: 'main' },
    observationType: 'ast_export',
    tool: 'SourceAnalysisAdapter',
    toolVersion: '1.0.0',
    digest: '3333333333333333333333333333333333333333333333333333333333333333',
    dataSnippet: 'def main(): pass',
    limitations: []
  }
];

const storyClipCheck = verifyBinaryIdentity('AI Video Creator', storyClipEvidence);
assert.notStrictEqual(storyClipCheck.detectedPackageId, 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_ACCOUNT_ID must NEVER be detected as packageId');
assert.strictEqual(storyClipCheck.detectedPackageId, 'storyclip-cli', 'Must derive authentic packageId from archive root folder StoryClip-CLI-master');
assert.strictEqual(storyClipCheck.isMismatch, false, 'Semantic media domain equivalence between "AI Video Creator" and "storyclip-cli" must prevent false-positive mismatch');
assert.strictEqual(storyClipCheck.warningNotice, undefined);
console.log('✓ Test 8: Archive with env vars and StoryClip-CLI-master derives storyclip-cli with zero collision banner');

console.log('ALL @reforge/blueprint IDENTITY-VERIFIER TESTS PASSED SUCCESSFULLY (8/8).');
