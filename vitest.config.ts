import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './apps/web/src'),
      '@jobs1111/shared-types': path.resolve(__dirname, './packages/shared-types/src/index.ts'),
      '@jobs1111/shared-utils': path.resolve(__dirname, './packages/shared-utils/src/index.ts'),
      '@jobs1111/validation': path.resolve(__dirname, './packages/validation/src/index.ts'),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    environment: 'node',
  },
});
