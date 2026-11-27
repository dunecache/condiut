import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Vite serves the webview during development; Tauri loads the built `dist/` in production. */
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  envPrefix: 'VITE_',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
