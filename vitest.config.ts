import { defineConfig } from 'vitest/config';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync('./package.json', 'utf-8'));

export default defineConfig({
  define: {
    __PACKAGE_VERSION__: JSON.stringify(pkg.version),
  },
  test: {
    exclude: ['tests/e2e/**', 'node_modules/**', 'dist/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.test.ts',
        'src/**/types.ts',
        // middleware.ts requires Astro runtime context (astro:middleware) — tested via e2e
        'src/middleware.ts',
        // bootstrap.ts is DOM wiring: covered in a real browser by tests/e2e
        'src/lib/dashboard/bootstrap.ts',
        // theme-switch.ts is browser-side vanilla JS (localStorage + DOM) — tested via e2e
        'src/scripts/theme-switch.ts',
      ],
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 85,
        statements: 90,
      },
    },
  },
});
