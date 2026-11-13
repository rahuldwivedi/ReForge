import * as fs from 'node:fs';
import * as path from 'node:path';
import { Logger } from '@nestjs/common';

const logger = new Logger('ExportStorageHelper');

export interface ExportFileRef {
  exportId: string;
  storagePath?: string;
}

/**
 * Removes physical .zip archives and temporary directories for a list of BlueprintExport records.
 */
export function cleanupExportFiles(exports: ExportFileRef[], exportsDir: string): number {
  let cleaned = 0;
  for (const exp of exports) {
    if (exp.storagePath && fs.existsSync(exp.storagePath)) {
      try {
        fs.unlinkSync(exp.storagePath);
      } catch (err: any) {
        logger.warn(`Failed to unlink export storagePath ${exp.storagePath}: ${err?.message}`);
      }
    }
    const zipPath = path.join(exportsDir, `${exp.exportId}.zip`);
    if (fs.existsSync(zipPath)) {
      try {
        fs.unlinkSync(zipPath);
      } catch (err: any) {
        logger.warn(`Failed to unlink export zip ${zipPath}: ${err?.message}`);
      }
    }
    const folderPath = path.join(exportsDir, exp.exportId);
    if (fs.existsSync(folderPath)) {
      try {
        fs.rmSync(folderPath, { recursive: true, force: true });
      } catch (err: any) {
        logger.warn(`Failed to remove export folder ${folderPath}: ${err?.message}`);
      }
    }
    cleaned++;
  }
  return cleaned;
}
