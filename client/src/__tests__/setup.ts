import { vi } from 'vitest';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
global.fetch = vi.fn();
