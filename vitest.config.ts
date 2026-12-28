import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __PROBE__: 'false' },
  test: { include: ['tests/unit/**/*.test.{ts,mjs}'], environment: 'node' },
});
