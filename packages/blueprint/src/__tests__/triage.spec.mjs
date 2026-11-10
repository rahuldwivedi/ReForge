import assert from 'node:assert';
import { triageFindings } from '../../dist/index.js';

console.log('Running @reforge/blueprint triage test suite...');

// Test 1: Android APK Boilerplate Filtering
const androidFindings = [
  {
    findingId: 'F-0001',
    category: 'api',
    title: 'Service: com.braze.push.BrazeFirebaseMessagingService',
    statement: 'Braze push messaging service declaration in AndroidManifest.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-0002',
    category: 'api',
    title: 'Receiver: com.adjust.sdk.AdjustReferrerReceiver',
    statement: 'Adjust telemetry receiver in manifest.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0002'],
    limitations: []
  },
  {
    findingId: 'F-0003',
    category: 'feature',
    title: 'classes2.dex',
    statement: 'Multidex split compiler chunk classes2.dex observed.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'DEX archive table',
    evidenceIds: ['EV-0003'],
    limitations: []
  },
  {
    findingId: 'F-0004',
    category: 'security',
    title: 'Permission: android.permission.ACCESS_ADSERVICES_AD_ID',
    statement: 'AdServices tracking permission declared.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0004'],
    limitations: []
  },
  {
    findingId: 'F-0005',
    category: 'screen',
    title: 'Activity: com.dominos.pizza.ui.CartActivity',
    statement: 'Shopping cart activity managing pizza order item customizations and subtotal.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest and bytecode',
    evidenceIds: ['EV-0005'],
    limitations: []
  },
  {
    findingId: 'F-0006',
    category: 'screen',
    title: 'Activity: com.dominos.pizza.ui.PizzaBuilderActivity',
    statement: 'Interactive crust, sauce, and topping customization configurator.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest and bytecode',
    evidenceIds: ['EV-0006'],
    limitations: []
  },
  {
    findingId: 'F-0007',
    category: 'api',
    title: 'Audio: Oboe SoundPool Subsystem',
    statement: 'Low-latency native sound playback subsystem.',
    epistemicStatus: 'observed',
    confidence: 0.9,
    confidenceBasis: 'Shared library import',
    evidenceIds: ['EV-0007'],
    limitations: []
  }
];

const androidTriage = triageFindings(androidFindings, 'android_apk');

assert.strictEqual(androidTriage.excludedBoilerplate.length, 4, 'Should exclude 4 boilerplate items (Braze, Adjust, multidex, ad permission)');
assert.ok(androidTriage.excludedBoilerplate.some(f => f.findingId === 'F-0001'), 'Braze excluded');
assert.ok(androidTriage.excludedBoilerplate.some(f => f.findingId === 'F-0002'), 'Adjust excluded');
assert.ok(androidTriage.excludedBoilerplate.some(f => f.findingId === 'F-0003'), 'classes2.dex excluded');
assert.ok(androidTriage.excludedBoilerplate.some(f => f.findingId === 'F-0004'), 'AdServices permission excluded');

assert.strictEqual(androidTriage.platformPrimitives.length, 1, 'Should classify Oboe audio as platform primitive');
assert.strictEqual(androidTriage.platformPrimitives[0].findingId, 'F-0007');

assert.strictEqual(androidTriage.businessSignals.length, 2, 'Should preserve CartActivity and PizzaBuilderActivity as business signals');
assert.ok(androidTriage.businessSignals.some(f => f.findingId === 'F-0005'), 'CartActivity preserved');
assert.ok(androidTriage.businessSignals.some(f => f.findingId === 'F-0006'), 'PizzaBuilderActivity preserved');
console.log('✓ Test 1: Android APK triage properly filters tracking/boilerplate and preserves domain activities');

// Test 2: Windows PE Section & OS DLL Filtering
const peFindings = [
  {
    findingId: 'F-0010',
    category: 'security',
    title: 'PE Section: .text',
    statement: 'Executable machine instructions container section.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'PE header',
    evidenceIds: ['EV-0010'],
    limitations: []
  },
  {
    findingId: 'F-0011',
    category: 'api',
    title: 'Import: KERNEL32.DLL (VirtualAlloc)',
    statement: 'Low-level virtual memory allocation primitive.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Import table',
    evidenceIds: ['EV-0011'],
    limitations: []
  },
  {
    findingId: 'F-0012',
    category: 'screen',
    title: 'Game Loop: CS2D Match Screen',
    statement: 'Top-down 2D multiplayer shooter viewport rendering and player state synchronization.',
    epistemicStatus: 'observed',
    confidence: 0.95,
    confidenceBasis: 'String pool and symbol analysis',
    evidenceIds: ['EV-0012'],
    limitations: []
  }
];

const peTriage = triageFindings(peFindings, 'windows_pe');
assert.strictEqual(peTriage.excludedBoilerplate.length, 2, 'Should exclude PE section and KERNEL32 import');
assert.strictEqual(peTriage.businessSignals.length, 1, 'Should preserve CS2D Match Screen as business signal');
assert.strictEqual(peTriage.businessSignals[0].findingId, 'F-0012');
console.log('✓ Test 2: Windows PE triage properly filters PE headers/OS imports and preserves game screens');

// Test 3: Electron & Web Webpack/Node_modules Filtering
const webFindings = [
  {
    findingId: 'F-0020',
    category: 'feature',
    title: 'Chunk: chunk-7a4f9b.js (__webpack_require__)',
    statement: 'Webpack bundle runtime chunk loader.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Bundle AST',
    evidenceIds: ['EV-0020'],
    limitations: []
  },
  {
    findingId: 'F-0021',
    category: 'api',
    title: 'Route: /api/v1/checkout/charge',
    statement: 'Card payment transaction submission endpoint.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Express router AST',
    evidenceIds: ['EV-0021'],
    limitations: []
  }
];

const webTriage = triageFindings(webFindings, 'electron_asar');
assert.strictEqual(webTriage.excludedBoilerplate.length, 1, 'Should exclude webpack chunk');
assert.strictEqual(webTriage.businessSignals.length, 1, 'Should preserve payment checkout route');
assert.strictEqual(webTriage.businessSignals[0].findingId, 'F-0021');
console.log('✓ Test 3: Web/Electron triage filters webpack boilerplate and preserves domain routes');

console.log('ALL @reforge/blueprint TRIAGE TESTS PASSED SUCCESSFULLY (3/3).');
