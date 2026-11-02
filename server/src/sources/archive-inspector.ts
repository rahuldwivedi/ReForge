import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { DetectedFormat } from '@reforge/contracts';

export interface ArchiveInspectionResult {
  valid: boolean;
  format: DetectedFormat;
  error?: string;
  entryCount: number;
  totalUncompressedSize: number;
}

export class ArchiveInspector {
  private static readonly MAX_UNCOMPRESSED_SIZE = 250 * 1024 * 1024; // 250 MB
  private static readonly MAX_ENTRIES = 10000;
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
      const headerBuf = Buffer.alloc(1024);
      const bytesRead = fs.readSync(fd, headerBuf, 0, 1024, 0);

      // 1. Check ZIP signature: PK\x03\x04
      if (bytesRead >= 4 && headerBuf[0] === 0x50 && headerBuf[1] === 0x4b && headerBuf[2] === 0x03 && headerBuf[3] === 0x04) {
        return this.inspectZip(fd, size);
      }

      // 2. Check ASAR signature: [0x04, 0x00, 0x00, 0x00] followed by size headers
      if (bytesRead >= 16 && headerBuf.readUInt32LE(0) === 4) {
        const payloadSize = headerBuf.readUInt32LE(4);
        const headerSize = headerBuf.readUInt32LE(8);
        const jsonSize = headerBuf.readUInt32LE(12);
        if (headerSize === payloadSize + 4 && jsonSize <= payloadSize && jsonSize > 0) {
          return this.inspectAsar(fd, jsonSize);
        }
      }

      // 3. Check TAR signature: "ustar" at offset 257
      if (bytesRead >= 512) {
        const magic = headerBuf.toString('ascii', 257, 262);
        if (magic.startsWith('ustar')) {
          return this.inspectTar(fd, size);
        }
      }

      // 4. Check JavaScript source/bundle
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

    // Read Central Directory
    const cdBuf = Buffer.alloc(centralDirSize);
    fs.readSync(fd, cdBuf, 0, centralDirSize, centralDirOffset);

    let offset = 0;
    let totalUncompressed = 0;
    let totalCompressed = 0;

    for (let i = 0; i < totalEntries; i++) {
      if (offset + 46 > centralDirSize) break;
      if (cdBuf.readUInt32LE(offset) !== 0x02014b50) {
        return { valid: false, format: 'zip_archive', error: 'Corrupt central directory record', entryCount: i, totalUncompressedSize: totalUncompressed };
      }

      const compSize = cdBuf.readUInt32LE(offset + 20);
      const uncompSize = cdBuf.readUInt32LE(offset + 24);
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

      // Check for path traversal
      if (this.isMaliciousPath(fileName)) {
        return { valid: false, format: 'zip_archive', error: `Security violation: Path traversal detected in entry "${fileName}"`, entryCount: i, totalUncompressedSize: totalUncompressed };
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

    return { valid: true, format: 'zip_archive', entryCount: totalEntries, totalUncompressedSize: totalUncompressed };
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

  private static inspectTar(fd: number, fileSize: number): ArchiveInspectionResult {
    let offset = 0;
    let entryCount = 0;
    let totalUncompressed = 0;
    const block = Buffer.alloc(512);

    while (offset + 512 <= fileSize) {
      fs.readSync(fd, block, 0, 512, offset);
      // Empty block check
      if (block.every(b => b === 0)) {
        break; // End of archive (two consecutive 512 zero blocks)
      }

      const name = block.toString('ascii', 0, 100).replace(/\0.*$/, '').trim();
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

    return { valid: true, format: 'tar_archive', entryCount, totalUncompressedSize: totalUncompressed };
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
