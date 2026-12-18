import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __PII_E2E__: 'false' },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node'
  }
});
