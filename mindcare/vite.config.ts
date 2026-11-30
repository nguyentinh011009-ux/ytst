import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'path';

function readYtsFirebaseConfig(): Record<string, string> {
  const fallback = {
    apiKey: 'AIzaSyBrrzgFyy4lNSg-LRKUmS2zlXrvFhRlk7E',
    authDomain: 'fuprjaiq.firebaseapp.com',
    projectId: 'fuprjaiq',
    storageBucket: 'fuprjaiq.firebasestorage.app',
    messagingSenderId: '697852673076',
    appId: '1:697852673076:web:be65900b79a79e5e231e61',
    measurementId: 'G-3TV6Z0LNCJ'
  };
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, '../assets/config.js'), 'utf8');
    const keys = [
      'apiKey',
      'authDomain',
      'projectId',
      'storageBucket',
      'messagingSenderId',
      'appId',
      'measurementId'
    ] as const;
    const extracted: Record<string, string> = {};
    for (const k of keys) {
      const m = raw.match(new RegExp(`${k}\\s*:\\s*["']([^"']+)["']`));
      if (m?.[1]) extracted[k] = m[1];
    }
    return extracted.projectId ? extracted : fallback;
  } catch {
    return fallback;
  }
}

function readYtsAllowedAdminEmails(): string[] {
  const fallback = [
    'nguyentinh011009@gmail.com',
    'tomizy09icloud@gmail.com',
    'nguyenthixuandongvts@gmail.com',
    'yte.thptvothisaubrvt@gmail.com',
    'nguyentinh52009@gmail.com'
  ];
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, '../assets/auth-check.js'), 'utf8');
    const blockMatch = raw.match(/ALLOWED_ADMIN_EMAILS\s*=\s*\[([\s\S]*?)\]/);
    if (!blockMatch?.[1]) return fallback;
    const emails = Array.from(blockMatch[1].matchAll(/["']([^"']+@[^"']+)["']/g)).map((m) =>
      m[1].trim().toLowerCase()
    );
    return emails.length > 0 ? emails : fallback;
  } catch {
    return fallback;
  }
}

const basePath = (process.env.VITE_BASE_PATH || '/mindcare/').trim();
const normalizedBase = basePath.replace(/\/+$/, '') || '/mindcare';

export default defineConfig({
  base: basePath,
  plugins: [react(), tailwindcss()],
  define: {
    __YTS_FIREBASE_CONFIG__: JSON.stringify(readYtsFirebaseConfig()),
    __YTS_ALLOWED_ADMIN_EMAILS__: JSON.stringify(readYtsAllowedAdminEmails())
  },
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
