import { describe, it, expect } from 'vitest';
import { ArchiveInspector } from './archive-inspector.js';

describe('ArchiveInspector', () => {
  describe('isMaliciousPath', () => {
    it('returns true for null bytes', () => {
      expect(ArchiveInspector.isMaliciousPath('foo\0bar')).toBe(true);
    });

    it('returns true for path traversal ../', () => {
      expect(ArchiveInspector.isMaliciousPath('../etc/passwd')).toBe(true);
    });

    it('returns true for bare ..', () => {
      expect(ArchiveInspector.isMaliciousPath('..')).toBe(true);
    });

    it('returns true for embedded /../', () => {
      expect(ArchiveInspector.isMaliciousPath('foo/../../bar')).toBe(true);
    });

    it('returns true for absolute paths', () => {
      expect(ArchiveInspector.isMaliciousPath('/etc/passwd')).toBe(true);
      expect(ArchiveInspector.isMaliciousPath('/foo/bar')).toBe(true);
    });

    it('returns true for Windows drive paths', () => {
      expect(ArchiveInspector.isMaliciousPath('C:\\Windows\\System32')).toBe(true);
    });

    it('returns true for empty path', () => {
      expect(ArchiveInspector.isMaliciousPath('')).toBe(true);
    });

    it('returns false for safe relative paths', () => {
      expect(ArchiveInspector.isMaliciousPath('main.js')).toBe(false);
      expect(ArchiveInspector.isMaliciousPath('dir/subdir/file.js')).toBe(false);
      expect(ArchiveInspector.isMaliciousPath('package.json')).toBe(false);
    });

    it('returns false for paths with dots in filename but no traversal', () => {
      expect(ArchiveInspector.isMaliciousPath('my.file.js')).toBe(false);
      expect(ArchiveInspector.isMaliciousPath('dir.my/file.js')).toBe(false);
    });
  });
});
