import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

const basePath = (process.env.VITE_BASE_PATH || '/mindcare/').trim();
const normalizedBase = basePath.replace(/\/+$/, '') || '/mindcare';

export default defineConfig({
  base: basePath,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'frontend/src'),
      '@shared': path.resolve(__dirname, 'shared')
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  },
  server: {
    port: 5173,
    host: '0.0.0.0',
    proxy: {
      '/mindcare/api': {
        target: 'http://127.0.0.1:3100',
        changeOrigin: true
      },
      ...(normalizedBase !== '/mindcare'
        ? {
            [`${normalizedBase}/api`]: {
              target: 'http://127.0.0.1:3100',
              changeOrigin: true
            }
          }
        : {})
    }
  }
});
