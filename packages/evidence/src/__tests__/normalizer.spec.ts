import assert from 'node:assert';
import { normalizeReaEvidence, validateEvidenceCoverage } from '../../dist/index.js';

console.log('Running @reforge/evidence multi-format normalizer test suite (TS)...');

// Helper to construct a synthetic REA graph node
function makeNode(kind: string, properties: Record<string, any>, options: {
  filePath?: string;
  label?: string;
  state?: 'observed' | 'inferred';
  startLine?: number;
  endLine?: number;
  limitations?: string[];
} = {}) {
  return {
    kind,
    observations: [
      {
        label: options.label || properties.name || kind,
        properties,
        limitations: options.limitations || [],
        evidence: {
          state: options.state || 'observed',
          location: {
            value: {
              source: options.filePath || 'synthetic-source',
              start: { line: options.startLine ?? 1, column: 0 },
              end: { line: options.endLine ?? 10, column: 0 }
            }
          },
          artifact: {
            sha256: 'a'.repeat(64)
          }
        }
      }
    ]
  };
}

function makeBundle(nodes: any[], limitations: string[] = []) {
  return {
    records: [
      {
        limitations,
        normalized_result: {
          graph: {
            nodes
          }
        }
      }
    ]
  };
}

// ==========================================
// Test Suite 1: Android APK Normalization
// ==========================================
console.log('\n--- 1. Testing Android APK Normalization ---');
const androidBundle = makeBundle([
  makeNode('android-permission', { name: 'android.permission.INTERNET', protectionLevel: 'normal' }, { filePath: 'AndroidManifest.xml' }),
  makeNode('android-activity', { name: 'com.example.MainActivity', exported: true, launchMode: 'singleTop' }, { filePath: 'AndroidManifest.xml' }),
  makeNode('android-service', { name: 'com.example.SyncService', exported: false, permission: 'android.permission.BIND_JOB_SERVICE' }, { filePath: 'AndroidManifest.xml' }),
  makeNode('android-receiver', { name: 'com.example.BootReceiver', exported: true }, { filePath: 'AndroidManifest.xml' }),
  makeNode('android-intent-action', { action: 'android.intent.action.MAIN', component: 'com.example.MainActivity' }, { filePath: 'AndroidManifest.xml' }),
  makeNode('android-provider', { name: 'com.example.DataProvider', authorities: 'com.example.provider', exported: false }, { filePath: 'AndroidManifest.xml' }),
  makeNode('dex-class', { name: 'Lcom/example/User;', access_flags: 'public', super_class: 'Ljava/lang/Object;' }, { filePath: 'classes.dex' })
]);

const apkRes = normalizeReaEvidence(androidBundle, 'art-apk-001', 'android_apk');
assert.strictEqual(apkRes.evidenceRecords.length, 7, 'Must produce 7 evidence records for APK');
assert.strictEqual(apkRes.findings.length, 8, 'Must produce 7 APK findings + 1 unknown boundary finding');

// Validate Permission finding
const permFinding = apkRes.findings.find((f) => f.title === 'Permission: android.permission.INTERNET');
assert.ok(permFinding, 'Must identify permission finding');
assert.strictEqual(permFinding.category, 'security');
assert.strictEqual(permFinding.epistemicStatus, 'observed');
assert.ok(permFinding.statement.includes('protection level: normal'));

// Validate Activity finding
const actFinding = apkRes.findings.find((f) => f.title === 'Activity: com.example.MainActivity');
assert.ok(actFinding, 'Must identify activity finding');
assert.strictEqual(actFinding.category, 'screen');
assert.strictEqual(actFinding.epistemicStatus, 'observed');
assert.ok(actFinding.statement.includes('(exported)'));
assert.ok(actFinding.statement.includes('launchMode: singleTop'));

// Validate Service finding
const srvFinding = apkRes.findings.find((f) => f.title === 'Service: com.example.SyncService');
assert.ok(srvFinding, 'Must identify service finding');
assert.strictEqual(srvFinding.category, 'feature');
assert.strictEqual(srvFinding.epistemicStatus, 'observed');

// Validate Receiver finding
const recFinding = apkRes.findings.find((f) => f.title === 'BroadcastReceiver: com.example.BootReceiver');
assert.ok(recFinding, 'Must identify receiver finding');
assert.strictEqual(recFinding.category, 'feature');

// Validate Intent Action finding
const intentFinding = apkRes.findings.find((f) => f.title === 'Intent Action: android.intent.action.MAIN');
assert.ok(intentFinding, 'Must identify intent action finding');
assert.strictEqual(intentFinding.category, 'workflow');

// Validate Provider finding
const provFinding = apkRes.findings.find((f) => f.title === 'ContentProvider: com.example.DataProvider');
assert.ok(provFinding, 'Must identify provider finding');
assert.strictEqual(provFinding.category, 'feature');
assert.ok(provFinding.statement.includes('authorities "com.example.provider"'));

// Validate DEX class finding
const dexFinding = apkRes.findings.find((f) => f.title === 'Class: Lcom/example/User;');
assert.ok(dexFinding, 'Must identify dex class finding');
assert.strictEqual(dexFinding.category, 'feature');

// Epistemic coverage check
const apkCov = validateEvidenceCoverage(apkRes.findings, apkRes.evidenceRecords);
assert.strictEqual(apkCov.valid, true, 'All observed APK findings must link to valid evidence records');
console.log('✓ Android APK normalization verified successfully.');

// ==========================================
// Test Suite 1b: Native REA Android JADX Normalization
// ==========================================
console.log('\n--- 1b. Testing Native REA Android JADX Normalization ---');
const nativeJadxBundle = {
  records: [
    {
      normalized_result: {
        permissions: [
          'android.permission.INTERNET',
          'android.permission.ACCESS_NETWORK_STATE'
        ],
        components: {
          items: [
            {
              declared_name: 'com.example.MainActivity',
              kind: 'activity',
              exported: true,
              actions: ['android.intent.action.MAIN', 'android.intent.action.VIEW']
            },
            {
              declared_name: 'com.example.SyncService',
              kind: 'service',
              exported: false,
              actions: []
            },
            {
              declared_name: 'com.example.BootReceiver',
              kind: 'receiver',
              exported: true,
              actions: ['android.intent.action.BOOT_COMPLETED']
            },
            {
              declared_name: 'com.example.FileProvider',
              kind: 'provider',
              exported: false,
              actions: []
            }
          ]
        }
      }
    }
  ]
};

const jadxRes = normalizeReaEvidence(nativeJadxBundle, 'art-jadx-001', 'android_apk');
assert.strictEqual(jadxRes.evidenceRecords.length, 6, 'Must produce 2 permission + 4 component evidence records');
assert.strictEqual(jadxRes.findings.length, 10, 'Must produce 9 JADX findings + 1 unknown boundary finding');
assert.strictEqual(jadxRes.summary.observedCount, 9, 'Must have 9 observed findings');

const jPerm = jadxRes.findings.find(f => f.title === 'Permission: android.permission.INTERNET');
assert.ok(jPerm, 'Must identify permission finding');
assert.strictEqual(jPerm.category, 'security');
assert.strictEqual(jPerm.epistemicStatus, 'observed');

const jAct = jadxRes.findings.find(f => f.title === 'Android activity: com.example.MainActivity');
assert.ok(jAct, 'Must identify activity finding');
assert.strictEqual(jAct.category, 'screen');
assert.strictEqual(jAct.epistemicStatus, 'observed');

const jSrv = jadxRes.findings.find(f => f.title === 'Android service: com.example.SyncService');
assert.ok(jSrv, 'Must identify service finding');
assert.strictEqual(jSrv.category, 'feature');

const jAction = jadxRes.findings.find(f => f.title === 'Intent Action: android.intent.action.MAIN');
assert.ok(jAction, 'Must identify intent action finding');
assert.strictEqual(jAction.category, 'api');

const jadxCov = validateEvidenceCoverage(jadxRes.findings, jadxRes.evidenceRecords);
assert.strictEqual(jadxCov.valid, true, 'All observed JADX findings must link to valid evidence records');
console.log('✓ Native REA Android JADX normalization verified successfully.');

// ==========================================
// Test Suite 2: Java JAR Normalization
// ==========================================
console.log('\n--- 2. Testing Java JAR Normalization ---');
const jarBundle = makeBundle([
  makeNode('java-rest-endpoint', { http_method: 'POST', path: '/api/v1/orders', controller: 'OrderController' }, { filePath: 'com/example/OrderController.class' }),
  makeNode('jpa-entity', { name: 'OrderEntity', table: 'orders', id_fields: ['id'] }, { filePath: 'com/example/OrderEntity.class' }),
  makeNode('spring-bean', { name: 'orderService', type: 'com.example.OrderServiceImpl', scope: 'singleton' }, { filePath: 'com/example/OrderServiceImpl.class' }),
  makeNode('java-class', { name: 'OrderValidator', modifiers: ['public', 'final'], interfaces: ['Validator'] }, { filePath: 'com/example/OrderValidator.class' })
]);

const jarRes = normalizeReaEvidence(jarBundle, 'art-jar-001', 'java_jar');
assert.strictEqual(jarRes.evidenceRecords.length, 4, 'Must produce 4 evidence records for JAR');
assert.strictEqual(jarRes.findings.length, 5, 'Must produce 4 JAR findings + 1 unknown boundary finding');

// Validate REST endpoint
const restFinding = jarRes.findings.find((f) => f.title === 'REST Endpoint: POST /api/v1/orders');
assert.ok(restFinding, 'Must identify REST endpoint');
assert.strictEqual(restFinding.category, 'api');
assert.strictEqual(restFinding.epistemicStatus, 'observed');
assert.ok(restFinding.statement.includes('OrderController'));

// Validate JPA entity
const jpaFinding = jarRes.findings.find((f) => f.title === 'JPA Entity: OrderEntity');
assert.ok(jpaFinding, 'Must identify JPA entity');
assert.strictEqual(jpaFinding.category, 'data_entity');
assert.strictEqual(jpaFinding.epistemicStatus, 'observed');
assert.ok(jpaFinding.statement.includes('table "orders"'));
assert.ok(jpaFinding.statement.includes('ID fields: id'));

// Validate Spring Bean
const beanFinding = jarRes.findings.find((f) => f.title === 'Spring Bean: orderService');
assert.ok(beanFinding, 'Must identify Spring bean');
assert.strictEqual(beanFinding.category, 'feature');
assert.ok(beanFinding.statement.includes('scope: singleton'));

// Validate Java Class
const classFinding = jarRes.findings.find((f) => f.title === 'Class: OrderValidator');
assert.ok(classFinding, 'Must identify Java class');
assert.strictEqual(classFinding.category, 'feature');
assert.ok(classFinding.statement.includes('implements Validator'));

const jarCov = validateEvidenceCoverage(jarRes.findings, jarRes.evidenceRecords);
assert.strictEqual(jarCov.valid, true, 'All observed JAR findings must link to valid evidence records');
console.log('✓ Java JAR normalization verified successfully.');

// ==========================================
// Test Suite 3: Windows PE (.exe) Normalization
// ==========================================
console.log('\n--- 3. Testing Windows PE (.exe) Normalization ---');
const peBundle = makeBundle([
  makeNode('pe-export', { name: 'CreateEngineInstance', ordinal: 1 }, { filePath: 'engine.dll' }),
  makeNode('pe-import', { dll: 'KERNEL32.dll', name: 'VirtualAlloc' }, { filePath: 'app.exe' }),
  makeNode('pe-section', { name: '.text', characteristics: ['MEM_EXECUTE', 'MEM_READ'] }, { filePath: 'app.exe' }),
  makeNode('dotnet-type', { name: 'AppManager', namespace: 'Reforge.Desktop', kind: 'class', base_type: 'System.Object' }, { filePath: 'Reforge.Desktop.dll' })
]);

const peRes = normalizeReaEvidence(peBundle, 'art-pe-001', 'windows_pe');
assert.strictEqual(peRes.evidenceRecords.length, 4, 'Must produce 4 evidence records for PE');
assert.strictEqual(peRes.findings.length, 5, 'Must produce 4 PE findings + 1 unknown boundary finding');

// Validate PE Export
const peExport = peRes.findings.find((f) => f.title.includes('CreateEngineInstance'));
assert.ok(peExport, 'Must identify PE export');
assert.strictEqual(peExport.category, 'api');
assert.strictEqual(peExport.epistemicStatus, 'observed');
assert.ok(peExport.statement.includes('ordinal 1'));

// Validate PE Import
const peImport = peRes.findings.find((f) => f.title.includes('KERNEL32.dll -> VirtualAlloc'));
assert.ok(peImport, 'Must identify PE import');
assert.strictEqual(peImport.category, 'api');
assert.strictEqual(peImport.epistemicStatus, 'observed');

// Validate PE Section
const peSection = peRes.findings.find((f) => f.title === 'PE Section: .text');
assert.ok(peSection, 'Must identify PE section');
assert.strictEqual(peSection.category, 'security');
assert.ok(peSection.statement.includes('MEM_EXECUTE'));

// Validate .NET Type
const dotnetType = peRes.findings.find((f) => f.title === '.NET class: Reforge.Desktop.AppManager');
assert.ok(dotnetType, 'Must identify .NET class');
assert.strictEqual(dotnetType.category, 'feature');
assert.ok(dotnetType.statement.includes('extends System.Object'));

const peCov = validateEvidenceCoverage(peRes.findings, peRes.evidenceRecords);
assert.strictEqual(peCov.valid, true, 'All observed PE findings must link to valid evidence records');
console.log('✓ Windows PE normalization verified successfully.');

// ==========================================
// Test Suite 4: Linux Debian (.deb) Normalization
// ==========================================
console.log('\n--- 4. Testing Linux Debian (.deb) Normalization ---');
const debBundle = makeBundle([
  makeNode('dpkg-package', { name: 'reforge-cli', version: '1.2.0', architecture: 'amd64' }, { filePath: 'control.tar.gz' }),
  makeNode('dpkg-dependency', { name: 'libc6', version: '>= 2.34' }, { filePath: 'control.tar.gz' }),
  makeNode('dpkg-maintainer-script', { script: 'postinst' }, { filePath: 'control.tar.gz/postinst' }),
  makeNode('elf-symbol', { name: 'reforge_init', binding: 'GLOBAL', visibility: 'DEFAULT' }, { filePath: 'usr/bin/reforge' }),
  makeNode('elf-section', { name: '.rodata', type: 'PROGBITS', flags: ['ALLOC'] }, { filePath: 'usr/bin/reforge' })
]);

const debRes = normalizeReaEvidence(debBundle, 'art-deb-001', 'debian_package');
assert.strictEqual(debRes.evidenceRecords.length, 5, 'Must produce 5 evidence records for DEB');
assert.strictEqual(debRes.findings.length, 6, 'Must produce 5 DEB findings + 1 unknown boundary finding');

// Validate Debian Package metadata
const debPkg = debRes.findings.find((f) => f.title === 'Debian Package: reforge-cli');
assert.ok(debPkg, 'Must identify Debian package');
assert.strictEqual(debPkg.category, 'feature');
assert.ok(debPkg.statement.includes('version 1.2.0'));
assert.ok(debPkg.statement.includes('amd64'));

// Validate Debian Dependency
const debDep = debRes.findings.find((f) => f.title === 'Dependency: libc6');
assert.ok(debDep, 'Must identify Debian dependency');
assert.strictEqual(debDep.category, 'feature');
assert.ok(debDep.statement.includes('>= 2.34'));

// Validate Maintainer Script
const debScript = debRes.findings.find((f) => f.title === 'Maintainer Script: postinst');
assert.ok(debScript, 'Must identify maintainer script');
assert.strictEqual(debScript.category, 'workflow');

// Validate ELF Symbol
const elfSym = debRes.findings.find((f) => f.title === 'ELF Symbol: reforge_init');
assert.ok(elfSym, 'Must identify ELF symbol');
assert.strictEqual(elfSym.category, 'api');
assert.ok(elfSym.statement.includes('GLOBAL'));

// Validate ELF Section
const elfSec = debRes.findings.find((f) => f.title === 'ELF Section: .rodata');
assert.ok(elfSec, 'Must identify ELF section');
assert.strictEqual(elfSec.category, 'security');

const debCov = validateEvidenceCoverage(debRes.findings, debRes.evidenceRecords);
assert.strictEqual(debCov.valid, true, 'All observed DEB findings must link to valid evidence records');
console.log('✓ Linux Debian normalization verified successfully.');

// ==========================================
// Test Suite 5: macOS DMG / .app Normalization
// ==========================================
console.log('\n--- 5. Testing macOS DMG / .app Normalization ---');
const appleBundle = makeBundle([
  makeNode('bundle-metadata', { bundle_id: 'com.reforge.desktop', version: '2.0.0', executable: 'ReForge' }, { filePath: 'Info.plist' }),
  makeNode('entitlement', { key: 'com.apple.security.network.client', value: true }, { filePath: 'Entitlements.plist' }),
  makeNode('objc-class', { name: 'RFAppDelegate', super_class: 'NSResponder', protocols: ['NSApplicationDelegate'] }, { filePath: 'Contents/MacOS/ReForge' }),
  makeNode('swift-type', { name: 'MainView', kind: 'struct', inheritance: ['View'] }, { filePath: 'Contents/MacOS/ReForge' }),
  makeNode('macho-section', { name: '__text', segment: '__TEXT' }, { filePath: 'Contents/MacOS/ReForge' }),
  makeNode('macho-symbol', { name: '_OBJC_CLASS_$_RFAppDelegate' }, { filePath: 'Contents/MacOS/ReForge' })
]);

const appleRes = normalizeReaEvidence(appleBundle, 'art-apple-001', 'macos_app_bundle');
assert.strictEqual(appleRes.evidenceRecords.length, 6, 'Must produce 6 evidence records for macOS');
assert.strictEqual(appleRes.findings.length, 7, 'Must produce 6 macOS findings + 1 unknown boundary finding');

// Validate Bundle Metadata
const appleMeta = appleRes.findings.find((f) => f.title === 'Bundle Metadata: com.reforge.desktop');
assert.ok(appleMeta, 'Must identify bundle metadata');
assert.strictEqual(appleMeta.category, 'feature');
assert.ok(appleMeta.statement.includes('executable: ReForge'));

// Validate Entitlement
const appleEnt = appleRes.findings.find((f) => f.title === 'Entitlement: com.apple.security.network.client');
assert.ok(appleEnt, 'Must identify entitlement');
assert.strictEqual(appleEnt.category, 'security');
assert.ok(appleEnt.statement.includes('true'));

// Validate ObjC Class
const objcClass = appleRes.findings.find((f) => f.title === 'ObjC Class: RFAppDelegate');
assert.ok(objcClass, 'Must identify ObjC class');
assert.strictEqual(objcClass.category, 'feature');
assert.ok(objcClass.statement.includes(': NSResponder'));
assert.ok(objcClass.statement.includes('<NSApplicationDelegate>'));

// Validate Swift Type
const swiftType = appleRes.findings.find((f) => f.title === 'Swift struct: MainView');
assert.ok(swiftType, 'Must identify Swift struct');
assert.strictEqual(swiftType.category, 'feature');
assert.ok(swiftType.statement.includes(': View'));

// Validate Mach-O Section
const machoSec = appleRes.findings.find((f) => f.title === 'Mach-O Section: __text');
assert.ok(machoSec, 'Must identify Mach-O section');
assert.strictEqual(machoSec.category, 'security');
assert.ok(machoSec.statement.includes('segment "__TEXT"'));

// Validate Mach-O Symbol
const machoSym = appleRes.findings.find((f) => f.title === 'Mach-O Symbol: _OBJC_CLASS_$_RFAppDelegate');
assert.ok(machoSym, 'Must identify Mach-O symbol');
assert.strictEqual(machoSym.category, 'api');

const appleCov = validateEvidenceCoverage(appleRes.findings, appleRes.evidenceRecords);
assert.strictEqual(appleCov.valid, true, 'All observed macOS findings must link to valid evidence records');
console.log('✓ macOS DMG / .app normalization verified successfully.');

// ==========================================
// Test Suite 6: Inferred and Dynamic Status
// ==========================================
console.log('\n--- 6. Testing Inferred & Epistemic Boundaries ---');
const inferredBundle = makeBundle([
  makeNode('electron-main', { resolved_path: 'dist/main.js' }, { state: 'inferred', filePath: 'package.json' })
]);
const inferredRes = normalizeReaEvidence(inferredBundle, 'art-inf-001');
const infFinding = inferredRes.findings.find((f) => f.title.includes('dist/main.js'));
assert.ok(infFinding, 'Must have entrypoint finding');
assert.strictEqual(infFinding.epistemicStatus, 'inferred', 'State inferred should map to inferred status');
assert.strictEqual(infFinding.confidence, 0.85);

// Check unknown limitation finding across all bundles
const unknownF = inferredRes.findings.find((f) => f.epistemicStatus === 'unknown');
assert.ok(unknownF, 'Must generate unknown limitation finding');
assert.strictEqual(unknownF.confidence, 0.0);
assert.strictEqual(unknownF.evidenceIds.length, 0);

console.log('✓ Inferred and epistemic boundaries verified successfully.');

// ==========================================
// Test Suite 7: Deep Native Binary & Rizin Triage Normalization
// ==========================================
console.log('\n--- 7. Testing Deep Native Binary & Rizin Triage Normalization ---');
const rizinBundle = {
  records: [
    {
      source_artifact: { path: 'AudioDSP.exe', format: 'windows_pe' },
      rizin_result: {
        arch: 'x86',
        bits: 64,
        compiler: 'msvc',
        isAslrEnabled: true,
        isDepEnabled: true
      },
      normalized_result: {
        graph: {
          nodes: [
            makeNode('demangled_class', {
              className: 'AudioDSP',
              methods: ['InitAudioEngine', 'ProcessBuffer'],
              signatures: ['AudioDSP::InitAudioEngine(void)', 'AudioDSP::ProcessBuffer(float*, int)']
            }, { filePath: 'AudioDSP.exe' }),
            makeNode('native_export', {
              name: '?InitAudioEngine@AudioDSP@@QEAAXXZ',
              demangled: 'AudioDSP::InitAudioEngine(void)',
              vaddr: 4198400
            }, { filePath: 'AudioDSP.exe' }),
            makeNode('library_binding', {
              category: 'audio',
              libraries: ['mmdevapi.dll', 'dsound.dll']
            }, { filePath: 'AudioDSP.exe' }),
            makeNode('string_literal', {
              value: '/api/v1/dsp/pipeline/config',
              isEndpoint: true
            }, { filePath: 'AudioDSP.exe' })
          ]
        }
      }
    }
  ]
};

const rizinRes = normalizeReaEvidence(rizinBundle, 'art-rz-001', 'windows_pe');
assert.strictEqual(rizinRes.evidenceRecords.length, 5, 'Must produce 5 evidence records (1 header + 4 nodes)');

// 1. Demangled Class finding
const rzClassFinding = rizinRes.findings.find((f) => f.title === 'Demangled Class: AudioDSP');
assert.ok(rzClassFinding, 'Must identify Demangled Class finding');
assert.strictEqual(rzClassFinding.category, 'feature');
assert.strictEqual(rzClassFinding.epistemicStatus, 'observed');
assert.ok(rzClassFinding.statement.includes('InitAudioEngine'));
assert.ok(rzClassFinding.statement.includes('ProcessBuffer'));

// 2. Native Export finding
const exportFinding = rizinRes.findings.find((f) => f.title === 'Native Export: AudioDSP::InitAudioEngine(void)');
assert.ok(exportFinding, 'Must identify Native Export finding');
assert.strictEqual(exportFinding.category, 'api');
assert.strictEqual(exportFinding.epistemicStatus, 'observed');

// 3. Library Binding finding
const libFinding = rizinRes.findings.find((f) => f.title === 'Library Binding: audio (mmdevapi.dll, dsound.dll)');
assert.ok(libFinding, 'Must identify Library Binding finding');
assert.strictEqual(libFinding.category, 'feature');
assert.strictEqual(libFinding.epistemicStatus, 'inferred');

// 4. String Endpoint finding
const endpointFinding = rizinRes.findings.find((f) => f.title === 'Endpoint Literal: /api/v1/dsp/pipeline/config');
assert.ok(endpointFinding, 'Must identify Endpoint Literal finding');
assert.strictEqual(endpointFinding.category, 'api');
assert.strictEqual(endpointFinding.epistemicStatus, 'observed');

// 5. Inferred Architecture finding
const archFinding = rizinRes.findings.find((f) => f.title === 'Architecture: x86_64 (msvc)');
assert.ok(archFinding, 'Must identify Inferred Architecture finding');
assert.strictEqual(archFinding.epistemicStatus, 'inferred');

const rizinCov = validateEvidenceCoverage(rizinRes.findings, rizinRes.evidenceRecords);
assert.strictEqual(rizinCov.valid, true, 'All observed rizin findings must link to valid evidence records');
console.log('✓ Deep Native Binary & Rizin Triage normalization verified successfully.');

console.log('\nALL NON-JS NORMALIZER TESTS PASSED (7/7 SUITES).');
