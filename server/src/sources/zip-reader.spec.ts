import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { HardenedZipReader } from './zip-reader.js';

function buildMinimalZip(entryName: string, uncompressedPayload: Buffer, declaredUncompSize?: number): Buffer {
  const comp = zlib.deflateRawSync(uncompressedPayload);
  const nameBuf = Buffer.from(entryName, 'utf8');
  const uncompSize = declaredUncompSize ?? uncompressedPayload.length;

  const localHeader = Buffer.alloc(30 + nameBuf.length);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4);
  localHeader.writeUInt16LE(8, 8); // deflate
  localHeader.writeUInt32LE(comp.length, 18);
  localHeader.writeUInt32LE(uncompSize, 22);
  localHeader.writeUInt16LE(nameBuf.length, 26);
  nameBuf.copy(localHeader, 30);

  const cdOffset = localHeader.length + comp.length;
  const cd = Buffer.alloc(46 + nameBuf.length);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt16LE(20, 4);
  cd.writeUInt16LE(20, 6);
  cd.writeUInt16LE(8, 10); // deflate
  cd.writeUInt32LE(comp.length, 20);
  cd.writeUInt32LE(uncompSize, 24);
  cd.writeUInt16LE(nameBuf.length, 28);
  cd.writeUInt32LE(0, 42); // localHeaderOffset
  nameBuf.copy(cd, 46);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);

  return Buffer.concat([localHeader, comp, cd, eocd]);
}

describe('HardenedZipReader', () => {
  const tmpDirs: string[] = [];

  afterEach(() => {
    for (const d of tmpDirs) {
      fs.rmSync(d, { recursive: true, force: true });
    }
    tmpDirs.length = 0;
  });

  it('rejects lying-size ZIP decompression bombs via maxOutputLength', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-bomb-'));
    tmpDirs.push(dir);

    const payload = Buffer.alloc(1024 * 1024, 0x41); // 1 MB compressible
    const lyingZip = buildMinimalZip('bomb.txt', payload, 128); // claims 128 bytes
    const zipPath = path.join(dir, 'bomb.zip');
    const outDir = path.join(dir, 'out');
    fs.writeFileSync(zipPath, lyingZip);

    expect(() => HardenedZipReader.extractToDirectory(zipPath, outDir)).toThrow();
  });

  it('rejects path traversal entries', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-trav-'));
    tmpDirs.push(dir);

    const travZip = buildMinimalZip('../evil.txt', Buffer.from('pwned'));
    const zipPath = path.join(dir, 'trav.zip');
    const outDir = path.join(dir, 'out');
    fs.writeFileSync(zipPath, travZip);

    expect(() => HardenedZipReader.extractToDirectory(zipPath, outDir)).toThrow(/Path traversal/);
  });

  it('extracts valid ZIP entries within budget', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-ok-'));
    tmpDirs.push(dir);

    const validZip = buildMinimalZip('src/hello.txt', Buffer.from('hello world'));
    const zipPath = path.join(dir, 'ok.zip');
    const outDir = path.join(dir, 'out');
    fs.writeFileSync(zipPath, validZip);

    const total = HardenedZipReader.extractToDirectory(zipPath, outDir);
    expect(total).toBe(11);
    expect(fs.readFileSync(path.join(outDir, 'src/hello.txt'), 'utf8')).toBe('hello world');
  });
});
