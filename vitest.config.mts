import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Many tests run the TypeScript compiler; on a busy CI runner one can pass 5 s.
    testTimeout: 30_000,
  },
});
