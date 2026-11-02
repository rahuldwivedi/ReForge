import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.{test,spec,e2e-spec}.ts', 'src/**/*.{test,spec}.ts'],
    testTimeout: 60000,
    hookTimeout: 60000,
    env: {
      NODE_BIN: '/home/rails/.nvm/versions/node/v22.23.5/bin/node',
      REA_BIN: '/home/rails/.nvm/versions/node/v22.23.5/lib/node_modules/rea-agents/scripts/rea.mjs'
    }
  }
});
