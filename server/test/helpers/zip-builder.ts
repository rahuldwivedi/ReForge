import * as crypto from 'node:crypto';

export interface ZipEntryOptions {
  name: string;
  content: string | Buffer;
  isSymlink?: boolean;
}

export function buildTestZip(entries: ZipEntryOptions[]): Buffer {
  const localHeaders: Buffer[] = [];
  const centralHeaders: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const contentBuf = Buffer.isBuffer(entry.content) ? entry.content : Buffer.from(entry.content, 'utf8');
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const size = contentBuf.length;

    // Local Header
    const lh = Buffer.alloc(30 + nameBuf.length + size);
    lh.writeUInt32LE(0x04034b50, 0); // Local header signature
    lh.writeUInt16LE(20, 4); // Version
    lh.writeUInt16LE(0, 6); // Flags
    lh.writeUInt16LE(0, 8); // Method: Store (0)
    lh.writeUInt16LE(0, 10); // Time
    lh.writeUInt16LE(0, 12); // Date
    lh.writeUInt32LE(0, 14); // CRC32
    lh.writeUInt32LE(size, 18); // Comp size
    lh.writeUInt32LE(size, 22); // Uncomp size
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    nameBuf.copy(lh, 30);
    contentBuf.copy(lh, 30 + nameBuf.length);
    localHeaders.push(lh);

    // Central Directory Header
    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0); // CD signature
    cd.writeUInt16LE(0x031e, 4); // Made by Unix
    cd.writeUInt16LE(20, 6); // Version needed
    cd.writeUInt16LE(0, 8); // Flags
    cd.writeUInt16LE(0, 10); // Method
    cd.writeUInt16LE(0, 12); // Time
    cd.writeUInt16LE(0, 14); // Date
    cd.writeUInt32LE(0, 16); // CRC32
    cd.writeUInt32LE(size, 20); // Comp size
    cd.writeUInt32LE(size, 24); // Uncomp size
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30); // Extra len
    cd.writeUInt16LE(0, 32); // Comment len
    cd.writeUInt16LE(0, 34); // Disk num
    cd.writeUInt16LE(0, 36); // Internal attr

    // External attr: symlink mode (0o120755) in high 16 bits if requested
    // Ensure unsigned 32-bit via >>> 0
    const rawAttr = entry.isSymlink ? (0o120755 << 16) : (0o100644 << 16);
    const externalAttr = rawAttr >>> 0;
    cd.writeUInt32LE(externalAttr, 38);
    cd.writeUInt32LE(offset, 42); // Offset of local header
    nameBuf.copy(cd, 46);
    centralHeaders.push(cd);

    offset += lh.length;
  }

  const cdOffset = offset;
  const cdTotalSize = centralHeaders.reduce((sum, h) => sum + h.length, 0);

  // End of Central Directory Record
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // EOCD signature
  eocd.writeUInt16LE(0, 4); // Disk
  eocd.writeUInt16LE(0, 6); // Start disk
  eocd.writeUInt16LE(entries.length, 8); // Entries this disk
  eocd.writeUInt16LE(entries.length, 10); // Total entries
  eocd.writeUInt32LE(cdTotalSize, 12); // CD size
  eocd.writeUInt32LE(cdOffset, 16); // CD offset
  eocd.writeUInt16LE(0, 20); // Comment len

  return Buffer.concat([...localHeaders, ...centralHeaders, eocd]);
}
