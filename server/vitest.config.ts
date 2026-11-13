import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.{test,spec,e2e-spec}.ts', 'src/**/*.{test,spec}.ts'],
    testTimeout: 60000,
    hookTimeout: 60000,
    env: {
      ...(process.env.NODE_BIN ? { NODE_BIN: process.env.NODE_BIN } : {}),
      ...(process.env.REA_BIN ? { REA_BIN: process.env.REA_BIN } : {})
    }
  }
});
