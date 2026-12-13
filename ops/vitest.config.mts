import { defineConfig } from 'vitest/config';
// server-only throws outside React Server Components; stub it for unit tests.
import path from 'node:path';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'src'), 'server-only': path.resolve(__dirname, 'tests/server-only-stub.ts') } },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', fileParallelism: false },
});
