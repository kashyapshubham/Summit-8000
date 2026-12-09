import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths so the build works from any folder on Hostinger (e.g. public_html/play/).
  base: './',
  server: { port: 5173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 6000 },
});
