import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { ArchiveInspector } from './archive-inspector.js';

export interface ZipEntryHeader {
  name: string;
  compMethod: number;
  compSize: number;
  uncompSize: number;
  localHdrOffset: number;
  isSymlink: boolean;
}

export class HardenedZipReader {
  static readonly DEFAULT_MAX_TOTAL_BYTES = 500 * 1024 * 1024;
  static readonly DEFAULT_MAX_ENTRY_BYTES = 100 * 1024 * 1024;
  static readonly DEFAULT_MAX_ENTRIES = 60_000;

  static openAndReadDirectory(
    filePath: string,
    maxEntries = HardenedZipReader.DEFAULT_MAX_ENTRIES
  ): { entries: ZipEntryHeader[]; fd: number; fileSize: number } {
    const stats = fs.statSync(filePath);
    const fileSize = stats.size;
    const fd = fs.openSync(filePath, 'r');

    try {
      const tailSize = Math.min(fileSize, 65557);
      const tailBuf = Buffer.alloc(tailSize);
      fs.readSync(fd, tailBuf, 0, tailSize, fileSize - tailSize);

      let eocdInTail = -1;
      for (let i = tailSize - 22; i >= 0; i--) {
        if (tailBuf.readUInt32LE(i) === 0x06054b50) {
          eocdInTail = i;
          break;
        }
      }
      if (eocdInTail === -1) {
        return { entries: [], fd, fileSize };
      }

      const totalEntries = tailBuf.readUInt16LE(eocdInTail + 10);
      const cdSize = tailBuf.readUInt32LE(eocdInTail + 12);
      const cdOffset = tailBuf.readUInt32LE(eocdInTail + 16);

      if (totalEntries > maxEntries) {
        throw new Error(`ZIP archive exceeds max entry count (${totalEntries} > ${maxEntries})`);
      }
      if (cdSize > fileSize || cdOffset + cdSize > fileSize) {
        throw new Error('Corrupt ZIP archive: central directory bounds exceed file size');
      }

      const cdBuf = Buffer.alloc(cdSize);
      fs.readSync(fd, cdBuf, 0, cdSize, cdOffset);

      const entries: ZipEntryHeader[] = [];
      let offset = 0;
      for (let i = 0; i < totalEntries; i++) {
        if (offset + 46 > cdSize) break;
        if (cdBuf.readUInt32LE(offset) !== 0x02014b50) break;

        const compMethod = cdBuf.readUInt16LE(offset + 10);
        const compSize = cdBuf.readUInt32LE(offset + 20);
        const uncompSize = cdBuf.readUInt32LE(offset + 24);
        const nameLen = cdBuf.readUInt16LE(offset + 28);
        const extraLen = cdBuf.readUInt16LE(offset + 30);
        const commentLen = cdBuf.readUInt16LE(offset + 32);
        const externalAttr = cdBuf.readUInt32LE(offset + 38);
        const localHdrOffset = cdBuf.readUInt32LE(offset + 42);

        if (compSize > fileSize) {
          throw new Error('Corrupt ZIP archive: compressed entry exceeds file size');
        }

        const unixMode = (externalAttr >> 16) & 0xffff;
        const isSymlink = (unixMode & 0o170000) === 0o120000;
        const name = cdBuf.toString('utf8', offset + 46, offset + 46 + nameLen);

        entries.push({ name, compMethod, compSize, uncompSize, localHdrOffset, isSymlink });
        offset += 46 + nameLen + extraLen + commentLen;
      }

      return { entries, fd, fileSize };
    } catch (err) {
      fs.closeSync(fd);
      throw err;
    }
  }

  static readEntryBytes(
    fd: number,
    fileSize: number,
    entry: ZipEntryHeader,
    maxOutputBytes = HardenedZipReader.DEFAULT_MAX_ENTRY_BYTES
  ): Buffer {
    if (entry.compSize > fileSize || entry.compSize > maxOutputBytes) {
      throw new Error(`ZIP entry "${entry.name}" compressed size exceeds limit (${entry.compSize})`);
    }
    if (entry.localHdrOffset + 30 > fileSize) {
      throw new Error(`Corrupt ZIP entry "${entry.name}": local header out of bounds`);
    }

    const lHdr = Buffer.alloc(30);
    fs.readSync(fd, lHdr, 0, 30, entry.localHdrOffset);
    const nameLen = lHdr.readUInt16LE(26);
    const extraLen = lHdr.readUInt16LE(28);
    const dataOffset = entry.localHdrOffset + 30 + nameLen + extraLen;

    if (dataOffset + entry.compSize > fileSize) {
      throw new Error(`Corrupt ZIP entry "${entry.name}": data exceeds file bounds`);
    }

    const compBuf = Buffer.alloc(entry.compSize);
    fs.readSync(fd, compBuf, 0, entry.compSize, dataOffset);

    if (entry.compMethod === 0) {
      if (compBuf.length > maxOutputBytes) {
        throw new Error(`Decompression bomb protection: entry "${entry.name}" exceeds budget`);
      }
      return compBuf;
    }

    if (entry.compMethod === 8) {
      const cap = entry.uncompSize > 0 ? Math.min(entry.uncompSize, maxOutputBytes) : maxOutputBytes;
      const out = zlib.inflateRawSync(compBuf, { maxOutputLength: Math.max(cap, 1) });
      if (entry.uncompSize > 0 && out.length > entry.uncompSize) {
        throw new Error(`Decompression bomb protection: entry "${entry.name}" exceeded declared size`);
      }
      return out;
    }

    return Buffer.alloc(0);
  }

  static extractToDirectory(
    zipPath: string,
    destDir: string,
    options?: { maxTotalBytes?: number; ignoreInvalidEntries?: boolean }
  ): number {
    const maxTotalBytes = options?.maxTotalBytes ?? HardenedZipReader.DEFAULT_MAX_TOTAL_BYTES;
    const { entries, fd, fileSize } = HardenedZipReader.openAndReadDirectory(zipPath);
    let totalExtracted = 0;

    try {
      for (const entry of entries) {
        if (entry.isSymlink) {
          if (options?.ignoreInvalidEntries) continue;
          throw new Error(`Security violation during extraction: symlink entry "${entry.name}"`);
        }
        if (ArchiveInspector.isMaliciousPath(entry.name)) {
          if (options?.ignoreInvalidEntries) continue;
          throw new Error(`Security violation during extraction: Path traversal entry "${entry.name}"`);
        }

        const targetFile = path.join(destDir, entry.name);
        if (entry.name.endsWith('/')) {
          fs.mkdirSync(targetFile, { recursive: true });
          continue;
        }

        const remainingBudget = maxTotalBytes - totalExtracted;
        if (remainingBudget <= 0) {
          throw new Error('Decompression bomb protection: total extracted size exceeds quota');
        }

        let data: Buffer;
        try {
          data = HardenedZipReader.readEntryBytes(fd, fileSize, entry, remainingBudget);
        } catch (err) {
          if (options?.ignoreInvalidEntries) continue;
          throw err;
        }

        totalExtracted += data.length;
        if (totalExtracted > maxTotalBytes) {
          throw new Error('Decompression bomb protection: total extracted size exceeds quota');
        }

        fs.mkdirSync(path.dirname(targetFile), { recursive: true });
        fs.writeFileSync(targetFile, data);
      }
      return totalExtracted;
    } finally {
      fs.closeSync(fd);
    }
  }
}
