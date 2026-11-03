# Phase 7 Specification: Multi-Format Application Intake & Analysis Expansion

**Goal:** Expand ReForge intake, inspection, and REA reverse-engineering capabilities beyond JavaScript/Electron to support all major application packaging formats (**Android APK, Java JAR, Windows PE .exe, Debian .deb, and macOS .dmg / .app bundles**) with strict worker isolation and provenance.

---

## 1. Executive Summary & Objective

ReForge currently supports JavaScript and Electron applications (`javascript_bundle`, `electron_asar`, `zip_archive`, `tar_archive`). Phase 7 extends the ingestion pipeline, archive inspection engine, and REA adapter architecture to handle native, managed, mobile, and server-side application artifacts.

Every ingested application must adhere to the **ReForge Agent Execution Contract**:
1. **Never execute untrusted code** directly on the host or inside API containers.
2. Maintain strict **epistemic rigor**: preserve provenance for `observed` facts (manifest entries, symbols, exported types, string locators) and classify reconstructed logic, workflows, and pseudo-code as `inferred` or `proposed`.
3. Support offline, deterministic Blueprint generation.

---

## 2. Format Specifications & REA Command Mapping

| Format | Target Platform | Signature & Detection | REA CLI Command / Tooling | Target Blueprint Extractions |
|---|---|---|---|---|
| **APK** (`.apk`) | Android / Mobile | ZIP signature (`PK\x03\x04`), contains `AndroidManifest.xml` & `classes.dex` | `rea project-android-application-graph`<br>`rea decode-android-resources`<br>`rea search-android-classes`<br>`rea trace-android-references` | Activities, fragments, navigation flows, permissions, intent filters, Room/SQLite schemas, REST endpoints |
| **JAR** (`.jar`) | Java / JVM Backend | ZIP signature (`PK\x03\x04`), contains `META-INF/MANIFEST.MF` & `.class` files | `rea analyze`<br>`rea extract-artifact`<br>JVM bytecode disassembly | REST controllers (Spring/Jakarta), database entities (JPA/Hibernate), business rules, service interfaces |
| **EXE / DLL** (`.exe`, `.dll`) | Windows Native & .NET | DOS header (`MZ` / `0x4D 0x5A`) & PE signature pointer (`PE\0\0`) | `rea project-managed-application-graph` (.NET)<br>`rea inspect-pe-exports`<br>`rea inspect-native-binary` | .NET types & APIs, P/Invoke boundaries, native exports/imports, UI layouts |
| **DEB** (`.deb`) | Debian / Ubuntu Linux | `ar` archive header (`!<arch>\n`), contains `control.tar.*` and `data.tar.*` | Unpack `data.tar.*` in ephemeral container<br>`rea inspect-native-binary`<br>`rea extract-artifact` | ELF binary symbols, configuration schemas, systemd services, IPC/D-Bus interfaces, CLI parameters |
| **DMG / .app** (`.dmg`, `.app.zip`) | macOS / Apple Native | DMG trailer (`koly` block) or zipped `.app` bundle with `Contents/Info.plist` & `Contents/MacOS/` | `rea project-apple-application-graph`<br>`rea demangle-swift`<br>`rea decode-interface-builder`<br>`rea trace-dylib-resolution` | AppKit/SwiftUI views, Swift/ObjC classes, exported Mach-O symbols, dynamic library dependencies |

---

## 3. Architecture & Pipeline Design

### 3.1 Contract & Schema Extensions (`@reforge/contracts`)
Update `DetectedFormatSchema` in `packages/contracts/src/artifact.ts`:
```typescript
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
```

### 3.2 Safe Intake & Magic Byte Inspection (`ArchiveInspector`)
The `ArchiveInspector` validates files before storage:
- **APK & JAR:** Parses central directory entries in the ZIP stream. If `AndroidManifest.xml` or `classes.dex` is present, it is typed as `android_apk`. If `META-INF/MANIFEST.MF` and `.class` files are detected, it is typed as `java_jar`.
- **EXE:** Reads DOS header (`MZ`), validates offset `0x3C` for PE header signature (`PE\0\0`), and differentiates between native PE and managed .NET CLI assemblies.
- **DEB:** Reads first 8 bytes for `!<arch>\n`, inspects the member table for `control.tar.*` and `data.tar.*`.
- **DMG & .app:** Sniffs `koly` block or inspects ZIP bundle for `Contents/Info.plist`.
- **Safety Boundaries:** Path traversal (`../`), null bytes (`\0`), absolute paths, zip bombs (>250MB uncompressed, compression ratio > 100), and symlinks are strictly rejected across all formats.

### 3.3 Modular Analysis Adapters (`server/src/analysis/`)
Refactor `REAAdapter` into a dispatching engine with modular format adapters:
- `AndroidAnalysisAdapter`: Ingests APK, executes `rea project-android-application-graph`, normalizes components into features and screen specs.
- `JavaAnalysisAdapter`: Ingests JAR, unpacks classes, maps annotations (`@RestController`, `@Entity`), and extracts API contracts and database designs.
- `WindowsAnalysisAdapter`: Ingests PE, executes `rea project-managed-application-graph` for .NET or `rea inspect-pe-exports` for native PE.
- `LinuxAnalysisAdapter`: Unpacks `data.tar` into ephemeral scratch space, runs `rea inspect-native-binary` on binaries.
- `AppleAnalysisAdapter`: Mounts/extracts bundle, executes `rea project-apple-application-graph` and `rea demangle-swift`.

### 3.4 Worker Security & Isolation Boundary
- Analysis of native binaries (PE, ELF, Mach-O) presents parser exploit risks.
- Analysis workers run inside unprivileged, ephemeral OCI containers (`runsc` / gVisor) with:
  - `--cap-drop=ALL`
  - `--security-opt=no-new-privileges`
  - Read-only root filesystem with ephemeral tmpfs scratch mounts
  - Zero network access (`--network none`)
  - Strict CPU and memory cgroups (max 2 cores, max 2GB RAM)
  - Process termination via `AbortSignal` with bounded timeouts (default 120s)

---

## 4. Phase 7 Subphases & Roadmap

### 7.1 Format Contracts & Capabilities
- [ ] Add `android_apk`, `java_jar`, `windows_pe`, `debian_package`, `macos_dmg`, and `macos_app_bundle` to `DetectedFormatSchema`.
- [ ] Update `CapabilitiesResponseSchema` to expose format support matrix and tool dependencies.
- [ ] Update frontend React dashboard badges for new formats.
- [ ] Add unit tests in `packages/contracts` for new format enums.

### 7.2 Multi-Format Archive Inspector & Safety Gates
- [ ] Implement APK ZIP table-of-contents inspection (`AndroidManifest.xml` / `classes.dex`).
- [ ] Implement JAR inspection (`META-INF/MANIFEST.MF` / `.class`).
- [ ] Implement Windows PE DOS/PE header inspection.
- [ ] Implement Debian `ar` archive inspection.
- [ ] Implement macOS DMG / `.app` bundle inspection.
- [ ] Unit tests for `ArchiveInspector` with real magic-byte fixtures for each format.

### 7.3 Analysis Adapter Architecture & Dispatcher
- [ ] Define `ApplicationAnalysisAdapter` interface.
- [ ] Implement `AndroidAnalysisAdapter` (`rea project-android-application-graph` + `decode-android-resources`).
- [ ] Implement `JavaAnalysisAdapter` (bytecode decompilation & AST analysis).
- [ ] Implement `WindowsAnalysisAdapter` (`rea project-managed-application-graph` & `inspect-pe-exports`).
- [ ] Implement `LinuxAnalysisAdapter` (Debian unpack + `inspect-native-binary`).
- [ ] Implement `AppleAnalysisAdapter` (`rea project-apple-application-graph` + `demangle-swift`).
- [ ] Implement analysis adapter registry and format dispatcher in `AnalysisModule`.

### 7.4 Evidence Normalization for Non-JS Formats
- [ ] Extend `@reforge/evidence` normalizer to process Android Application Graph JSON into canonical `EvidenceRecord` and `Finding` schemas.
- [ ] Extend normalizer for Java REST endpoints and JPA entities.
- [ ] Extend normalizer for Windows .NET types and native PE exports.
- [ ] Extend normalizer for Linux Debian packages and Apple application graphs.
- [ ] Enforce epistemic labeling (`observed` for concrete symbols, `inferred` for reconstructed flows).

### 7.5 Testing, Fixtures & Verification
- [ ] Create synthetic minimal fixtures for APK, JAR, EXE, DEB, and DMG in `fixtures/`.
- [ ] Automated integration tests for artifact upload, inspection, and format detection across all 5 formats.
- [ ] End-to-end analysis tests for each format producing valid, verifiable blueprints.
- [ ] Verify generated AI agent handoff prompts (`FIRST-PROMPT.md`) accurately guide modernization of legacy mobile/desktop apps into modern web/cloud stacks.
