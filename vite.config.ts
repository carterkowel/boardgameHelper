import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  // Relative asset paths so the built site works from any folder (e.g. GitHub Pages).
  base: './',
  oxc: {
    jsx: { runtime: 'automatic', importSource: 'preact' },
  },
  test: {
    // The exhaustive reference-scorer test takes about 5 minutes; run it with `npm run test:exhaustive`.
    exclude: mode === 'exhaustive' ? configDefaults.exclude : [...configDefaults.exclude, '**/*.exhaustive.test.ts'],
  },
}));
