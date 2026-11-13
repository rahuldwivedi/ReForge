import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { DetectedFormat } from '@reforge/contracts';

export type PolyglotProjectType = 'python' | 'go' | 'rust' | 'node' | 'c_cpp' | 'shell' | 'generic';

export interface ProjectMetadata {
  projectType: PolyglotProjectType;
  entrypoints: string[];
  manifests?: string[];
  languages?: Record<string, number>;
  frameworks?: string[];
  isCliTool?: boolean;
  isMediaPipeline?: boolean;
}

export interface ArchiveInspectionResult {
  valid: boolean;
  format: DetectedFormat;
  error?: string;
  entryCount: number;
  totalUncompressedSize: number;
  installerType?: 'inno_setup' | 'nsis';
  warnings?: string[];
  metadata?: ProjectMetadata;
}

export class ArchiveInspector {
  private static readonly MAX_UNCOMPRESSED_SIZE = 500 * 1024 * 1024; // 500 MB
  private static readonly MAX_ENTRIES = 60000;
  private static readonly MAX_COMPRESSION_RATIO = 100;

  /**
   * Detects format and performs security checks on the uploaded file.
   */
  static inspect(filePath: string, originalFilename: string): ArchiveInspectionResult {
    const stats = fs.statSync(filePath);
    const size = stats.size;
    if (size === 0) {
      return { valid: false, format: 'unknown', error: 'File is empty (0 bytes)', entryCount: 0, totalUncompressedSize: 0 };
    }

    const fd = fs.openSync(filePath, 'r');
    try {
      // Read more bytes to support HFS+ signature at offset 1024 (needs 1026 bytes)
      const headerBuf = Buffer.alloc(2048);
      const bytesRead = fs.readSync(fd, headerBuf, 0, 2048, 0);

      // 1. Check ZIP signature: PK\x03\x04 (covers ZIP, APK, JAR, DOCX, etc.)
      if (bytesRead >= 4 && headerBuf[0] === 0x50 && headerBuf[1] === 0x4b && headerBuf[2] === 0x03 && headerBuf[3] === 0x04) {
        return this.inspectZip(fd, size);
      }

      // 2. Check Windows PE signature: MZ (0x4D 0x5A) at offset 0, PE\0\0 at offset from 0x3C
      if (bytesRead >= 64 && headerBuf[0] === 0x4d && headerBuf[1] === 0x5a) {
        const peOffset = headerBuf.readUInt32LE(0x3c);
        if (peOffset > 0 && peOffset + 4 <= bytesRead && headerBuf[peOffset] === 0x50 && headerBuf[peOffset + 1] === 0x45 && headerBuf[peOffset + 2] === 0x00 && headerBuf[peOffset + 3] === 0x00) {
          return this.inspectPe(fd, size, headerBuf);
        }
      }

      // 3. Check ASAR signature: [0x04, 0x00, 0x00, 0x00] followed by size headers
      if (bytesRead >= 16 && headerBuf.readUInt32LE(0) === 4) {
        const payloadSize = headerBuf.readUInt32LE(4);
        const headerSize = headerBuf.readUInt32LE(8);
        const jsonSize = headerBuf.readUInt32LE(12);
        // ASAR payload = (header - 4 byte signature) + file data
        // headerSize = 16 + jsonSize, payloadSize = (headerSize - 4) + fileData
        // So payloadSize >= headerSize - 4 (when file data is empty)
        if (payloadSize >= headerSize - 4 && jsonSize <= headerSize - 16 && jsonSize > 0) {
          return this.inspectAsar(fd, jsonSize);
        }
      }

      // 4. Check TAR signature: "ustar" at offset 257
      if (bytesRead >= 512) {
        const magic = headerBuf.toString('ascii', 257, 262);
        if (magic.startsWith('ustar')) {
          return this.inspectTar(fd, size);
        }
      }

      // 5. Check Debian .deb (ar archive): "!<arch>\n" at offset 0
      if (bytesRead >= 8 && headerBuf.toString('ascii', 0, 8) === '!<arch>\n') {
        return this.inspectDeb(fd, size);
      }

      // 6. Check macOS DMG (koly header) or DMG with HFS+/APFS
      if (bytesRead >= 1026) {
        // Check for koly signature at offset 512 (DMG)
        const dmgMagic = headerBuf.toString('ascii', 512, 516);
        if (dmgMagic === 'koly') {
          return this.inspectDmg(fd, size);
        }
        // Check for HFS+ signature at offset 1024 (0x482B = 'H+')
        if (headerBuf.readUInt16BE(1024) === 0x482b) {
          return this.inspectDmg(fd, size);
        }
        // Check for APFS signature at offset 1024 (0x4E58 = 'NX')
        if (headerBuf.readUInt16BE(1024) === 0x4e58) {
          return this.inspectDmg(fd, size);
        }
      }

      // 7. Check TAR signature: "ustar" at offset 257 (fallback for smaller files)
      if (bytesRead >= 512) {
        const magic = headerBuf.toString('ascii', 257, 262);
        if (magic.startsWith('ustar')) {
          return this.inspectTar(fd, size);
        }
      }

      // 8. Check Debian .deb (ar archive): "!<arch>\n" at offset 0
      if (bytesRead >= 8 && headerBuf.toString('ascii', 0, 8) === '!<arch>\n') {
        return this.inspectDeb(fd, size);
      }

      // 9. Check JavaScript source/bundle
      const ext = path.extname(originalFilename).toLowerCase();
      if (ext === '.js' || ext === '.mjs' || ext === '.cjs' || ext === '.ts') {
        const sample = headerBuf.toString('utf8', 0, bytesRead);
        // Ensure no binary null characters
        if (!sample.includes('\0')) {
          return { valid: true, format: 'javascript_bundle', entryCount: 1, totalUncompressedSize: size };
        }
      }

      return { valid: false, format: 'unknown', error: 'Unsupported file format or invalid file signature', entryCount: 0, totalUncompressedSize: 0 };
    } finally {
      fs.closeSync(fd);
    }
  }

  private static inspectZip(fd: number, fileSize: number): ArchiveInspectionResult {
    // Read End of Central Directory Record (EOCD) from the end of file
    // EOCD signature: PK\x05\x06 (0x06054b50)
    const searchLen = Math.min(fileSize, 65557); // Max EOCD with comment is 65k
    const eocdBuf = Buffer.alloc(searchLen);
    fs.readSync(fd, eocdBuf, 0, searchLen, fileSize - searchLen);

    let eocdOffset = -1;
    for (let i = searchLen - 22; i >= 0; i--) {
      if (eocdBuf.readUInt32LE(i) === 0x06054b50) {
        eocdOffset = fileSize - searchLen + i;
        break;
      }
    }

    if (eocdOffset === -1) {
      return { valid: false, format: 'zip_archive', error: 'Corrupt ZIP archive: missing EOCD record', entryCount: 0, totalUncompressedSize: 0 };
    }

    const eocdData = Buffer.alloc(22);
    fs.readSync(fd, eocdData, 0, 22, eocdOffset);
    const totalEntries = eocdData.readUInt16LE(10);
    const centralDirSize = eocdData.readUInt32LE(12);
    const centralDirOffset = eocdData.readUInt32LE(16);

    if (totalEntries > this.MAX_ENTRIES) {
      return { valid: false, format: 'zip_archive', error: `Archive contains too many entries (${totalEntries} > ${this.MAX_ENTRIES})`, entryCount: totalEntries, totalUncompressedSize: 0 };
    }

    if (centralDirSize > fileSize || centralDirOffset + centralDirSize > fileSize) {
      return { valid: false, format: 'zip_archive', error: 'Corrupt ZIP archive: central directory bounds exceed file size', entryCount: totalEntries, totalUncompressedSize: 0 };
    }

    // Read Central Directory
    const cdBuf = Buffer.alloc(centralDirSize);
    fs.readSync(fd, cdBuf, 0, centralDirSize, centralDirOffset);

    let offset = 0;
    let totalUncompressed = 0;
    let totalCompressed = 0;
    let isApk = false;
    let isJar = false;
    const fileNames: string[] = [];

    for (let i = 0; i < totalEntries; i++) {
      if (offset + 46 > centralDirSize) break;
      if (cdBuf.readUInt32LE(offset) !== 0x02014b50) {
        return { valid: false, format: 'zip_archive', error: 'Corrupt central directory record', entryCount: i, totalUncompressedSize: totalUncompressed };
      }

      const compSize = cdBuf.readUInt32LE(offset + 20);
      const uncompSize = cdBuf.readUInt32LE(offset + 24);
      if (compSize > fileSize) {
        return { valid: false, format: 'zip_archive', error: 'Corrupt ZIP archive: compressed entry exceeds file size', entryCount: i, totalUncompressedSize: totalUncompressed };
      }
      const nameLen = cdBuf.readUInt16LE(offset + 28);
      const extraLen = cdBuf.readUInt16LE(offset + 30);
      const commentLen = cdBuf.readUInt16LE(offset + 32);
      const externalAttr = cdBuf.readUInt32LE(offset + 38);

      // Check unix file attributes for symlinks: (attr >> 16) & 0o170000 === 0o120000
      const unixMode = (externalAttr >> 16) & 0xffff;
      if ((unixMode & 0o170000) === 0o120000) {
        return { valid: false, format: 'zip_archive', error: 'Security violation: Archive contains symbolic links', entryCount: i, totalUncompressedSize: totalUncompressed };
      }

      const fileName = cdBuf.toString('utf8', offset + 46, offset + 46 + nameLen);
      fileNames.push(fileName);

      // Check for path traversal
      if (this.isMaliciousPath(fileName)) {
        return { valid: false, format: 'zip_archive', error: `Security violation: Path traversal detected in entry "${fileName}"`, entryCount: i, totalUncompressedSize: totalUncompressed };
      }

      // Detect APK: AndroidManifest.xml at root
      if (fileName === 'AndroidManifest.xml') {
        isApk = true;
      }
      // Detect JAR: META-INF/MANIFEST.MF
      if (fileName === 'META-INF/MANIFEST.MF') {
        isJar = true;
      }
      // Also check for .class files indicating JAR
      if (fileName.endsWith('.class')) {
        isJar = true;
      }

      totalUncompressed += uncompSize;
      totalCompressed += compSize;

      if (totalUncompressed > this.MAX_UNCOMPRESSED_SIZE) {
        return { valid: false, format: 'zip_archive', error: `Decompression bomb protection: Uncompressed size exceeds ${this.MAX_UNCOMPRESSED_SIZE / (1024 * 1024)}MB`, entryCount: i, totalUncompressedSize: totalUncompressed };
      }

      offset += 46 + nameLen + extraLen + commentLen;
    }

    if (totalCompressed > 0 && totalUncompressed / totalCompressed > this.MAX_COMPRESSION_RATIO && totalUncompressed > 10 * 1024 * 1024) {
      return { valid: false, format: 'zip_archive', error: 'Decompression bomb protection: Excessive compression ratio detected', entryCount: totalEntries, totalUncompressedSize: totalUncompressed };
    }

    // Determine specific ZIP-based format
    let format: DetectedFormat = 'zip_archive';
    if (isApk) format = 'android_apk';
    else if (isJar) format = 'java_jar';

    let metadata: ProjectMetadata | undefined;
    if (format === 'zip_archive') {
      metadata = this.classifyPolyglotProject(fileNames);
    }

    return { valid: true, format, entryCount: totalEntries, totalUncompressedSize: totalUncompressed, metadata };
  }

  private static inspectAsar(fd: number, jsonSize: number): ArchiveInspectionResult {
    const jsonBuf = Buffer.alloc(jsonSize);
    fs.readSync(fd, jsonBuf, 0, jsonSize, 16);

    let header: any;
    try {
      header = JSON.parse(jsonBuf.toString('utf8'));
    } catch {
      return { valid: false, format: 'electron_asar', error: 'Invalid ASAR header JSON', entryCount: 0, totalUncompressedSize: 0 };
    }

    let entryCount = 0;
    let totalSize = 0;

    const traverse = (node: any, currentPath: string): string | null => {
      if (!node || typeof node !== 'object') return null;
      if (node.files) {
        for (const [name, child] of Object.entries<any>(node.files)) {
          if (this.isMaliciousPath(name)) {
            return `Security violation: Path traversal in ASAR entry "${name}"`;
          }
          if (child && child.link) {
            return `Security violation: Symbolic link in ASAR entry "${name}"`;
          }
          entryCount++;
          if (child && typeof child.size === 'number') {
            totalSize += child.size;
          }
          if (entryCount > this.MAX_ENTRIES) {
            return `ASAR contains too many entries (> ${this.MAX_ENTRIES})`;
          }
          if (totalSize > this.MAX_UNCOMPRESSED_SIZE) {
            return `ASAR exceeds size limit (${this.MAX_UNCOMPRESSED_SIZE / (1024 * 1024)}MB)`;
          }
          const err = traverse(child, path.join(currentPath, name));
          if (err) return err;
        }
      }
      return null;
    };

    const err = traverse(header, '');
    if (err) {
      return { valid: false, format: 'electron_asar', error: err, entryCount, totalUncompressedSize: totalSize };
    }

    return { valid: true, format: 'electron_asar', entryCount, totalUncompressedSize: totalSize };
  }

private static inspectPe(fd: number, fileSize: number, headerBuf: Buffer): ArchiveInspectionResult {
    // PE format detected via MZ + PE\0\0 signature
    // For format detection, we do basic validation. Deep parsing happens during analysis.
    const peOffset = headerBuf.readUInt32LE(0x3c);
    const coffHeaderOffset = peOffset + 4;
    
    if (coffHeaderOffset + 20 > fileSize) {
      // File too small for COFF header, but MZ+PE signatures are valid
      return { valid: true, format: 'windows_pe', entryCount: 0, totalUncompressedSize: fileSize };
    }
    
    const coffHeader = Buffer.alloc(20);
    const bytesRead = fs.readSync(fd, coffHeader, 0, 20, coffHeaderOffset);
    if (bytesRead < 20) {
      return { valid: true, format: 'windows_pe', entryCount: 0, totalUncompressedSize: fileSize };
    }
    
    const numberOfSections = coffHeader.readUInt16LE(2);
    const sizeOfOptionalHeader = coffHeader.readUInt16LE(16);
    const characteristics = coffHeader.readUInt16LE(18);
    
    const optionalHeaderOffset = coffHeaderOffset + 20;
    const optionalHeaderSize = sizeOfOptionalHeader;
    
    if (optionalHeaderOffset + optionalHeaderSize > fileSize) {
      return { valid: true, format: 'windows_pe', entryCount: numberOfSections, totalUncompressedSize: fileSize };
    }
    
    // Read first 96 bytes of optional header to check magic (PE32 vs PE32+)
    const readSize = Math.min(optionalHeaderSize, 96);
    const optionalHeader = Buffer.alloc(readSize);
    const bytesReadOptional = fs.readSync(fd, optionalHeader, 0, readSize, optionalHeaderOffset);
    
    if (bytesReadOptional < 2) {
      return { valid: true, format: 'windows_pe', entryCount: numberOfSections, totalUncompressedSize: fileSize };
    }
    
    const magic = optionalHeader.readUInt16LE(0);
    const isPe32Plus = magic === 0x20b; // PE32+ (64-bit)
    const isPe32 = magic === 0x10b; // PE32 (32-bit)
    
    if (!isPe32 && !isPe32Plus) {
      return { valid: true, format: 'windows_pe', entryCount: numberOfSections, totalUncompressedSize: fileSize };
    }
    
    // Check for .NET managed assembly (CLI header in data directories)
    const dataDirOffset = optionalHeaderOffset + (isPe32Plus ? 112 : 96);
    let cliHeaderRva = 0;
    let cliHeaderSize = 0;
    
    if (fileSize >= dataDirOffset + 8) {
      const dataDir = Buffer.alloc(8);
      fs.readSync(fd, dataDir, 0, 8, dataDirOffset + 14 * 8); // CLI header is directory 14
      cliHeaderRva = dataDir.readUInt32LE(0);
      cliHeaderSize = dataDir.readUInt32LE(4);
    }
    
    const isManaged = cliHeaderRva !== 0 && cliHeaderSize !== 0;
    
    // Scan for installer signatures in first 64KB
    const scanSize = Math.min(65536, fileSize);
    const scanBuf = Buffer.alloc(scanSize);
    fs.readSync(fd, scanBuf, 0, scanSize, 0);
    const scanStr = scanBuf.toString('binary');
    
    let installerType: 'inno_setup' | 'nsis' | undefined;
    const warnings: string[] = [];
    
    // Inno Setup signatures
    if (scanStr.includes('Setup Data') || scanStr.includes('JR.Inno.Setup') || scanStr.includes('Inno Setup')) {
      installerType = 'inno_setup';
    }
    // NSIS signatures
    else if (scanStr.includes('NullsoftInst') || scanStr.includes('NSIS') || scanStr.includes('!@Install@!')) {
      installerType = 'nsis';
    }
    
    if (installerType) {
      warnings.push(`Windows installer package detected (${installerType}). Binary packages embedded payload files.`);
    }
    
    // Estimate size from sections
    let totalSize = fileSize;
    
    return { 
      valid: true, 
      format: 'windows_pe', 
      entryCount: numberOfSections, 
      totalUncompressedSize: totalSize,
      installerType,
      warnings
    };
  }

  private static inspectDeb(fd: number, fileSize: number): ArchiveInspectionResult {
    // Debian .deb is an ar archive with !<arch>\n magic
    // Structure: 8-byte magic, then series of 60-byte file headers
    // Files typically: debian-binary, control.tar.*, data.tar.*
    
    let offset = 8; // Skip !<arch>\n
    let entryCount = 0;
    let totalUncompressed = 0;
    let hasControlTar = false;
    let hasDataTar = false;
    let hasDebianBinary = false;

    while (offset + 60 <= fileSize) {
      const header = Buffer.alloc(60);
      fs.readSync(fd, header, 0, 60, offset);
      
      const name = header.toString('ascii', 0, 16).trim();
      const sizeStr = header.toString('ascii', 48, 58).trim();
      const size = parseInt(sizeStr, 10) || 0;
      
      if (name === 'debian-binary') hasDebianBinary = true;
      else if (name.startsWith('control.tar')) hasControlTar = true;
      else if (name.startsWith('data.tar')) hasDataTar = true;
      
      if (name && name !== '/') {
        entryCount++;
        totalUncompressed += size;
      }
      
      if (totalUncompressed > this.MAX_UNCOMPRESSED_SIZE) {
        return { valid: false, format: 'debian_package', error: 'Decompression bomb protection: Total size exceeds limit', entryCount, totalUncompressedSize: totalUncompressed };
      }
      
      if (entryCount > this.MAX_ENTRIES) {
        return { valid: false, format: 'debian_package', error: 'Archive contains too many entries', entryCount, totalUncompressedSize: totalUncompressed };
      }
      
      // ar entries are padded to even byte boundary
      const padding = size % 2;
      offset += 60 + size + padding;
    }

    // Validate .deb structure
    if (!hasDebianBinary || !hasControlTar || !hasDataTar) {
      return { valid: false, format: 'debian_package', error: 'Invalid .deb structure: missing required components', entryCount, totalUncompressedSize: totalUncompressed };
    }

    return { valid: true, format: 'debian_package', entryCount, totalUncompressedSize: totalUncompressed };
  }

  private static inspectDmg(fd: number, fileSize: number): ArchiveInspectionResult {
    // Check UDIF 'koly' trailer at fileSize - 512, or bzip2/zlib/APFS/HFS+ signatures
    if (fileSize >= 512) {
      const trailer = Buffer.alloc(4);
      fs.readSync(fd, trailer, 0, 4, fileSize - 512);
      if (trailer.toString('ascii') === 'koly') {
        return { valid: true, format: 'macos_dmg', entryCount: 1, totalUncompressedSize: fileSize };
      }
    }
    const hdr = Buffer.alloc(Math.min(fileSize, 2048));
    fs.readSync(fd, hdr, 0, hdr.length, 0);
    const hasMagic =
      (hdr.length >= 3 && hdr[0] === 0x42 && hdr[1] === 0x5a && hdr[2] === 0x68) || // BZh (bzip2)
      (hdr.length >= 2 && hdr[0] === 0x78 && (hdr[1] === 0x9c || hdr[1] === 0x01 || hdr[1] === 0xda)) || // zlib
      hdr.includes(Buffer.from('koly')) ||
      hdr.includes(Buffer.from('NXSB')) || // APFS
      hdr.includes(Buffer.from('H+')); // HFS+
    if (!hasMagic) {
      return { valid: false, format: 'macos_dmg', error: 'Invalid DMG image: missing UDIF koly trailer or filesystem magic', entryCount: 0, totalUncompressedSize: 0 };
    }
    return { valid: true, format: 'macos_dmg', entryCount: 1, totalUncompressedSize: fileSize };
  }

  private static inspectTar(fd: number, fileSize: number): ArchiveInspectionResult {
    let offset = 0;
    let entryCount = 0;
    let totalUncompressed = 0;
    const block = Buffer.alloc(512);
    const fileNames: string[] = [];

    while (offset + 512 <= fileSize) {
      fs.readSync(fd, block, 0, 512, offset);
      // Empty block check
      if (block.every(b => b === 0)) {
        break; // End of archive (two consecutive 512 zero blocks)
      }

      const name = block.toString('ascii', 0, 100).replace(/\0.*$/, '').trim();
      fileNames.push(name);
      const typeFlag = String.fromCharCode(block[156]);
      const sizeStr = block.toString('ascii', 124, 136).replace(/\0.*$/, '').trim();
      const entrySize = parseInt(sizeStr, 8) || 0;

      if (this.isMaliciousPath(name)) {
        return { valid: false, format: 'tar_archive', error: `Security violation: Path traversal in TAR entry "${name}"`, entryCount, totalUncompressedSize: totalUncompressed };
      }

      // Typeflag '1' = hardlink, '2' = symlink
      if (typeFlag === '1' || typeFlag === '2') {
        return { valid: false, format: 'tar_archive', error: `Security violation: Link entry (${typeFlag === '2' ? 'symlink' : 'hardlink'}) in TAR entry "${name}"`, entryCount, totalUncompressedSize: totalUncompressed };
      }

      entryCount++;
      totalUncompressed += entrySize;

      if (entryCount > this.MAX_ENTRIES) {
        return { valid: false, format: 'tar_archive', error: 'Archive contains too many entries', entryCount, totalUncompressedSize: totalUncompressed };
      }

      if (totalUncompressed > this.MAX_UNCOMPRESSED_SIZE) {
        return { valid: false, format: 'tar_archive', error: 'Decompression bomb protection: Total size exceeds limit', entryCount, totalUncompressedSize: totalUncompressed };
      }

      // Next block: header is 512, data is padded to 512
      offset += 512 + Math.ceil(entrySize / 512) * 512;
    }

    const metadata = this.classifyPolyglotProject(fileNames);
    return { valid: true, format: 'tar_archive', entryCount, totalUncompressedSize: totalUncompressed, metadata };
  }

  public static classifyPolyglotProject(fileNames: string[]): ProjectMetadata {
    const entrypoints: string[] = [];
    const manifests: string[] = [];
    const frameworks: string[] = [];
    let isCliTool = false;
    let isMediaPipeline = false;

    let pythonFiles = 0;
    let goFiles = 0;
    let rustFiles = 0;
    let cppFiles = 0;
    let nodeFiles = 0;
    let shellFiles = 0;
    let hasElectron = false;

    for (const rawName of fileNames) {
      if (!rawName) continue;
      const lower = rawName.toLowerCase();
      const base = path.basename(lower);
      const ext = path.extname(lower);

      // Check keywords for CLI & Media pipeline
      if (/(?:^|[_\-/])(?:cli|cmd|command|argparse|typer|click|terminal|cobra|clap)(?:[_\-.]|$)/.test(lower)) {
        isCliTool = true;
      }
      if (/(?:moviepy|ffmpeg|video|render|audio|voice|tts|clip|subtitle|whisper|storyclip|transcrib)/.test(lower)) {
        isMediaPipeline = true;
      }

      // Check Python
      if (ext === '.py') {
        pythonFiles++;
        if (/^(main|__main__|cli|app|run|entry|storyclip)\.py$/.test(base)) {
          entrypoints.push(rawName);
        }
      } else if (['requirements.txt', 'pyproject.toml', 'setup.py', 'pipfile', 'pipfile.lock', 'poetry.lock'].includes(base)) {
        pythonFiles += 5; // Manifest weighting
        manifests.push(rawName);
        if (base === 'setup.py') entrypoints.push(rawName);
      }

      // Check Go
      if (ext === '.go') {
        goFiles++;
        if (base === 'main.go' || lower.includes('/cmd/')) {
          entrypoints.push(rawName);
        }
      } else if (base === 'go.mod' || base === 'go.sum') {
        goFiles += 5;
        manifests.push(rawName);
      }

      // Check Rust
      if (ext === '.rs') {
        rustFiles++;
        if (base === 'main.rs' || base === 'lib.rs') {
          entrypoints.push(rawName);
        }
      } else if (base === 'cargo.toml' || base === 'cargo.lock') {
        rustFiles += 5;
        manifests.push(rawName);
      }

      // Check C / C++
      if (['.c', '.cpp', '.cc', '.cxx', '.h', '.hpp'].includes(ext)) {
        cppFiles++;
        if (/^(main\.c|main\.cpp|main\.cc)$/.test(base)) {
          entrypoints.push(rawName);
        }
      } else if (base === 'cmakelists.txt' || base === 'makefile') {
        cppFiles += 5;
        manifests.push(rawName);
      }

      // Check Node / JS / TS
      if (['.js', '.ts', '.mjs', '.cjs', '.jsx', '.tsx'].includes(ext)) {
        nodeFiles++;
        if (/^(main|index|cli|app)\.(js|ts|mjs|cjs)$/.test(base) || lower.startsWith('bin/')) {
          entrypoints.push(rawName);
        }
        if (lower.includes('electron') || base === 'preload.js') {
          hasElectron = true;
        }
      } else if (base === 'package.json') {
        nodeFiles += 5;
        manifests.push(rawName);
      }

      // Check Shell
      if (['.sh', '.bash'].includes(ext)) {
        shellFiles++;
        if (/^(entrypoint|run|start|build)\.sh$/.test(base)) {
          entrypoints.push(rawName);
        }
      } else if (base === 'dockerfile') {
        shellFiles += 3;
        manifests.push(rawName);
      }
    }

    if (hasElectron) {
      frameworks.push('electron');
    }

    const languages: Record<string, number> = {
      python: pythonFiles,
      go: goFiles,
      rust: rustFiles,
      node: nodeFiles,
      c_cpp: cppFiles,
      shell: shellFiles
    };

    let projectType: PolyglotProjectType = 'generic';
    const counts = [
      { type: 'python' as const, count: pythonFiles },
      { type: 'go' as const, count: goFiles },
      { type: 'rust' as const, count: rustFiles },
      { type: 'node' as const, count: nodeFiles },
      { type: 'c_cpp' as const, count: cppFiles },
      { type: 'shell' as const, count: shellFiles }
    ].sort((a, b) => b.count - a.count);

    if (counts[0].count > 0) {
      projectType = counts[0].type;
    }

    return {
      projectType,
      entrypoints: Array.from(new Set(entrypoints)),
      manifests: Array.from(new Set(manifests)),
      languages,
      frameworks,
      isCliTool,
      isMediaPipeline
    };
  }

  public static isMaliciousPath(filePath: string): boolean {
    if (!filePath) return true;
    // Check for null bytes
    if (filePath.includes('\0')) return true;
    // Check for path traversal components
    const normalized = path.normalize(filePath).replace(/\\/g, '/');
    if (normalized.startsWith('../') || normalized === '..' || normalized.includes('/../')) {
      return true;
    }
    // Check for absolute paths
    if (path.isAbsolute(filePath) || filePath.startsWith('/') || filePath.startsWith('\\') || /^[a-zA-Z]:/.test(filePath)) {
      return true;
    }
    return false;
  }
}