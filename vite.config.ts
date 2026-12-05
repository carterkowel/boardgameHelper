import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  // Relative asset paths so the built site works from any folder (e.g. GitHub Pages).
  base: './',
  test: {
    // The exhaustive test takes about 5 minutes; run it with `npm run test:exhaustive`.
    exclude: mode === 'exhaustive' ? configDefaults.exclude : [...configDefaults.exclude, '**/*.exhaustive.test.ts'],
  },
}));
