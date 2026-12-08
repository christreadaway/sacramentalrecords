import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  root: '.',
  publicDir: 'public',
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
  },
  server: {
    port: Number(process.env.VITE_PORT || 5173),
    proxy: {
      '/api': {
        // Override with SRMS_API_PORT when the API runs on another port (tests, parallel dev servers)
        target: `http://localhost:${process.env.SRMS_API_PORT || process.env.PORT || 3000}`,
        changeOrigin: true,
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src/client'),
    },
  },
});
