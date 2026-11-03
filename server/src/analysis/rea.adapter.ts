/**
 * Backward compatibility alias for REAAdapter.
 * Points to the refactored ElectronAnalysisAdapter.
 */
import { ElectronAnalysisAdapter } from './adapters/electron-analysis.adapter.js';

export { ElectronAnalysisAdapter as REAAdapter };
export type { AnalysisResult as REAAnalysisResult, AnalysisPreflightResult as REAPreflightResult } from './adapters/analysis-adapter.interface.js';
