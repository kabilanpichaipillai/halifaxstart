import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // FastAPI backend (see CLAUDE.md); only used when VITE_USE_MOCK_API=false.
    proxy: { '/api': 'http://localhost:8000' },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
    testTimeout: 15000,
    // #203: only used with `npm run test:coverage` (vitest --coverage), so `npm test` is unchanged.
    // That script also doubles testTimeout: V8 coverage makes the slowest admin page tests about
    // 3x slower, which can pass 15 s in a full parallel run.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{js,jsx}'],
      // main.jsx only mounts the app; test files and test setup are not app code.
      exclude: ['src/main.jsx', 'src/test/**', '**/*.test.{js,jsx}'],
      reporter: ['text-summary', 'cobertura'],
      // The course rubric asks for more than 75 % line coverage.
      thresholds: { lines: 75 },
    },
  },
});
