import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// base './' — the artifact is served under a claude.ai path, so asset URLs must be relative.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', assetsDir: 'assets', chunkSizeWarningLimit: 1500 }, // exceljs + heic2any load lazily, only when needed
  test: { environment: 'node' },
});
